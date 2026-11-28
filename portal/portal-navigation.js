(() => {
  if (new URLSearchParams(location.search).has('fresh-review')) {
    for (const link of document.querySelectorAll('a[data-portal-target]')) {
      const destination = new URL(link.href);
      if (destination.origin !== location.origin) continue;
      destination.searchParams.set('fresh-review', '1');
      link.href = destination.href;
    }
    const mode = document.createElement('span');
    mode.className = 'review-indicator';
    mode.textContent = 'Clean review · saves stay in this tab';
    document.querySelector('.preview-build')?.after(mode);
  }
  // Enable validated launch controls only after the current route is known
  // (must happen before returnAnchor.focus(), because inert elements cannot take focus).
  for (const link of document.querySelectorAll('a[data-portal-target][inert]')) link.removeAttribute('inert');
  // When the built-in return link takes a reviewer back to a demo card,
  // show that card and resume keyboard navigation at its launch control.
  const returnAnchor = ['#launch-specterflow', '#launch-cryptcraft'].includes(location.hash)
    ? document.getElementById(location.hash.slice(1)) : null;
  if (returnAnchor) {
    returnAnchor.focus({ preventScroll: true });
    returnAnchor.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
  // Static published hosts may not set the local preview headers. Keep their
  // ordinary links unchanged; this guard is for the Node loopback launcher.
  if (location.hostname !== '127.0.0.1') return;
  const release = document.querySelector('meta[name="cryptbone-preview-build"]')?.content;
  if (!/^[a-f0-9]{16}$/.test(release ?? '')) return;
  const routes = new Map([['portal', '/'], ['specterflow', '/specterflow/'], ['cryptcraft', '/cryptcraft/']]);
  const status = document.createElement('p');
  status.id = 'portal-navigation-status';
  status.dataset.portalStatus = '';
  status.className = 'portal-navigation-status';
  status.setAttribute('role', 'status');
  let pending;
  function mark(link, message) {
    if (status.previousElementSibling !== link) {
      status.previousElementSibling?.removeAttribute('aria-describedby');
      link.insertAdjacentElement('afterend', status);
    }
    status.textContent = message;
    link.setAttribute('aria-describedby', status.id);
    // The feedback follows its link; on small viewports it may otherwise fall
    // below the fold. Bring it into view only if the user is still on this link.
    if (!message.startsWith('Checking') && (document.activeElement === link || document.activeElement === document.body)) {
      const bounds = status.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      if (bounds.top < top || bounds.bottom > bottom) status.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }
  document.addEventListener('click', async event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
    const link = event.target.closest('a[data-portal-target]');
    if (!link || link.target || link.download) return;
    const url = new URL(link.href);
    const role = link.dataset.portalTarget;
    if (url.origin !== location.origin || url.pathname !== routes.get(role)) return;
    event.preventDefault();
    if (pending?.link === link) return;
    if (pending) {
      pending.controller.abort();
      pending.link.removeAttribute('aria-busy');
    }
    const controller = new AbortController();
    const attempt = pending = { link, controller };
    const timeout = setTimeout(() => controller.abort(), 2500);
    link.setAttribute('aria-busy', 'true');
    mark(link, 'Checking this local preview…');
    try {
      const reply = await fetch(url.href, { method: 'HEAD', cache: 'no-store', redirect: 'error', signal: controller.signal });
      if (pending !== attempt) return;
      if (!reply.ok) {
        mark(link, 'This local entry was not available. Start the same preview and try again.');
      } else if (reply.headers.get('X-CryptBone-Entry') !== role ||
                 reply.headers.get('X-CryptBone-Build') !== release) {
        mark(link, 'A different local preview is running. Reload when ready to open that build. This tab and its progress were not changed.');
      } else {
        status.remove();
        link.removeAttribute('aria-describedby');
        location.assign(url.href);
        return;
      }
    } catch {
      if (pending !== attempt) return;
      mark(link, 'Local preview is not responding. Start the same preview, then try this link again.');
    } finally {
      clearTimeout(timeout);
      if (pending === attempt) {
        pending = undefined;
        link.removeAttribute('aria-busy');
      }
    }
    // Report next to the attempted link without taking focus from a different control.
  });
})();
