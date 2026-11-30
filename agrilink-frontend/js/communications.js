async function loadInboxCount() {
  if (!state.user) return;
  try {
    const notifications = await apiRequest('/notifications');
    const badge = document.querySelector('#inboxCount');
    if (!badge) return;
    const unread = notifications.filter((item) => !item.read).length;
    badge.textContent = String(unread);
    badge.hidden = unread === 0;
    badge.setAttribute('aria-label', `${unread} unread notifications`);
  } catch (error) {
    console.warn('Could not load inbox notifications.', error);
  }
}

async function openInbox() {
  if (!state.user) {
    openAuth('login');
    toast('Sign in to open your messages and notifications.');
    return;
  }
  try {
    await apiRequest('/notifications/read', {method: 'PATCH'});
  } catch (error) {
    console.warn('Could not mark notifications as read.', error);
  }
  await loadInboxCount();
  openDashboard('messages');
}

async function messageUser(userId, name) {
  if (!state.user) {
    openAuth('login');
    toast('Sign in to message this farmer or buyer.');
    return;
  }
  if (Number(userId) === Number(state.user.id)) {
    toast('This is your own listing.');
    return;
  }
  openMessageComposer(Number(userId), name);
}

document.querySelector('#headerActions')?.addEventListener('click', (event) => {
  if (event.target.closest('#openInboxBtn')) openInbox();
});

for (const selector of ['#productGrid', '#equipmentGrid']) {
  document.querySelector(selector)?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-message-user]');
    if (button) messageUser(button.dataset.messageUser, button.dataset.messageName);
  });
}

window.addEventListener('agrilink:updated', loadInboxCount);
window.addEventListener('focus', loadInboxCount);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loadInboxCount();
});
window.setInterval(() => {
  if (document.visibilityState === 'visible') loadInboxCount();
}, 30000);
