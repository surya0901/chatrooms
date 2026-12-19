const $ = (id) => document.getElementById(id);

const socket = io({ autoConnect: false });
let me = null; // { name, room } once joined
let lastAuthor = null;
let lastDay = null;
const typers = new Set();

const REASONS = {
  'name-taken': 'Someone in that room already has that name.',
  'bad-name': 'Names need 1 to 20 characters.',
  'bad-room': 'Room names need at least one letter or number.',
  'slow-down': 'You are sending messages too quickly. Give it a second.',
  'bad-text': 'That message is empty or over 500 characters.',
  'not-joined': 'You are not in a room any more. Rejoining…',
};

// ---------- joining ----------

const hashRoom = decodeURIComponent(location.hash.slice(1));
if (hashRoom) $('room').value = hashRoom;
$('name').value = sessionStorage.getItem('name') ?? '';

$('join-form').addEventListener('submit', (event) => {
  event.preventDefault();
  join($('name').value, $('room').value);
});

async function join(name, room) {
  if (!socket.connected) socket.connect();
  const reply = await socket.emitWithAck('join', { name, room });

  if (!reply.ok) {
    showDoor(REASONS[reply.reason] ?? 'Could not join.');
    return;
  }

  me = { name: reply.name, room: reply.room };
  sessionStorage.setItem('name', me.name);
  history.replaceState(null, '', `#${me.room}`);

  $('door').hidden = true;
  $('app').hidden = false;
  $('room-name').textContent = me.room;
  document.title = `${me.room} · Chatrooms`;

  $('messages').replaceChildren();
  lastAuthor = lastDay = null;
  reply.history.forEach(addMessage);
  renderMembers(reply.members);
  scrollToEnd(true);
  $('text').focus();
}

function showDoor(error) {
  $('app').hidden = true;
  $('door').hidden = false;
  $('join-error').textContent = error ?? '';
  $('join-error').hidden = !error;
}

$('leave').addEventListener('click', () => {
  socket.disconnect();
  me = null;
  showDoor();
});

$('copy-link').addEventListener('click', async () => {
  await navigator.clipboard.writeText(location.href);
  $('copy-link').textContent = 'Copied';
  setTimeout(() => ($('copy-link').textContent = 'Copy invite link'), 1500);
});

// ---------- connection state ----------

socket.on('disconnect', (reason) => {
  if (!me || reason === 'io client disconnect') return;
  setStatus('Connection lost. Trying to reconnect…');
});

// The server forgets us when the socket drops, so a reconnect has to join again.
// Rejoining also refetches history, which fills in anything we missed.
socket.on('connect', () => {
  if (!me) return;
  setStatus(null);
  join(me.name, me.room);
});

function setStatus(text) {
  $('status').textContent = text ?? '';
  $('status').hidden = !text;
}

// ---------- messages ----------

socket.on('message', (message) => {
  const stick = nearEnd();
  addMessage(message);
  typers.delete(message.name);
  renderTyping();
  if (stick || message.name === me?.name) scrollToEnd();
});

socket.on('presence', ({ type, name, members }) => {
  const stick = nearEnd();
  renderMembers(members);
  addNote(type === 'join' ? `${name} joined` : `${name} left`);
  typers.delete(name);
  renderTyping();
  if (stick) scrollToEnd();
});

function addMessage({ name, text, ts }) {
  const when = new Date(ts);
  const day = when.toDateString();
  if (day !== lastDay) {
    const li = el('li', 'day', dayLabel(when));
    $('messages').append(li);
    lastDay = day;
    lastAuthor = null;
  }

  const li = el('li', 'msg');
  const first = name !== lastAuthor;
  if (first) li.classList.add('first');
  li.style.setProperty('--tint', tint(name));

  const time = el('time', null, when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  time.dateTime = when.toISOString();

  const right = el('div');
  if (first) right.append(el('span', 'who', name));
  // textContent, never innerHTML: message text is untrusted.
  right.append(el('p', 'body', text));

  li.append(time, right);
  $('messages').append(li);
  lastAuthor = name;
}

function addNote(text) {
  $('messages').append(el('li', 'note', text));
  lastAuthor = null;
}

function renderMembers(members) {
  $('count').textContent = `(${members.length})`;
  $('members').replaceChildren(
    ...members.map((name) => {
      const li = el('li', name === me?.name ? 'me' : null, name);
      li.style.setProperty('--tint', tint(name));
      return li;
    }),
  );
}

// ---------- composer ----------

const input = $('text');
let typingTimer = null;

$('composer').addEventListener('submit', (event) => {
  event.preventDefault();
  send();
});

input.addEventListener('keydown', (event) => {
  // Enter sends, Shift+Enter is a new line. Skip while an IME is composing.
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    send();
  }
});

input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight}px`;

  // Send "started typing" once, then "stopped" after two quiet seconds.
  if (!typingTimer) socket.emit('typing', true);
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 2000);
});

function stopTyping() {
  if (!typingTimer) return;
  clearTimeout(typingTimer);
  typingTimer = null;
  socket.emit('typing', false);
}

async function send() {
  const text = input.value;
  if (!text.trim()) return;

  const reply = await socket.emitWithAck('message', { text });
  if (!reply.ok) {
    // Keep the draft in the box so nothing typed is lost.
    setStatus(REASONS[reply.reason] ?? 'Message not sent.');
    setTimeout(() => setStatus(null), 3000);
    if (reply.reason === 'not-joined' && me) join(me.name, me.room);
    return;
  }

  input.value = '';
  input.style.height = 'auto';
  stopTyping();
}

socket.on('typing', ({ name, isTyping }) => {
  if (isTyping) typers.add(name);
  else typers.delete(name);
  renderTyping();
});

function renderTyping() {
  const names = [...typers];
  $('typing').textContent =
    names.length === 0
      ? ''
      : names.length === 1
        ? `${names[0]} is typing…`
        : names.length === 2
          ? `${names[0]} and ${names[1]} are typing…`
          : 'Several people are typing…';
}

// ---------- helpers ----------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Same name, same colour, on every client. Hash the name to a hue.
function tint(name) {
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  // 137 is close to the golden angle, which spreads nearby hashes around the wheel.
  return `hsl(${(hash * 137) % 360} 48% 36%)`;
}

function dayLabel(date) {
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

// Only follow new messages if the reader is already at the bottom.
function nearEnd() {
  const list = $('messages');
  return list.scrollHeight - list.scrollTop - list.clientHeight < 80;
}

function scrollToEnd(instant = false) {
  const list = $('messages');
  list.scrollTo({ top: list.scrollHeight, behavior: instant ? 'instant' : 'auto' });
}
