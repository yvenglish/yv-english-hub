// The installed mobile app scrolls its content pane; browsers scroll the page.
export function scrollPageToTop() {
  const pane = document.querySelector('.pwa-student-shell .student-content');
  if (pane && window.matchMedia('(max-width: 768px)').matches) pane.scrollTo({ top: 0, behavior: 'instant' });
  else window.scrollTo(0, 0);
}
