const menu = document.querySelector('.nav-toggle');
const nav = document.querySelector('.site-nav');

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}

menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') === 'false'));
nav.addEventListener('click', event => {
  if (event.target.closest('a')) setMenu(false);
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});

const figureDialog = document.querySelector('#figure-dialog');
const expanded = document.querySelector('#expanded-figure');
const caption = document.querySelector('#figure-dialog-caption');
document.querySelectorAll('.figure-zoom, .figure-link').forEach(button => {
  button.addEventListener('click', () => {
    const figure = button.closest('figure');
    const source = figure.querySelector('img');
    expanded.src = source.currentSrc || source.src;
    expanded.alt = source.alt;
    caption.textContent = figure.querySelector('figcaption')?.firstChild.textContent.trim() || source.alt;
    figureDialog.showModal();
  });
});

document.querySelector('#close-figure').addEventListener('click', () => figureDialog.close());
figureDialog.addEventListener('click', event => {
  if (event.target === figureDialog) figureDialog.close();
});

const bibtex = document.querySelector('#bibtex');
const copy = document.querySelector('#copy-bib');
const copyStatus = document.querySelector('#copy-status');
let resetCopy;

fetch('data/survey.bib')
  .then(response => {
    if (!response.ok) throw new Error(`Citation could not be loaded (${response.status})`);
    return response.text();
  })
  .then(contents => {
    bibtex.textContent = contents.trim();
    copy.disabled = false;
  })
  .catch(() => { bibtex.textContent = 'Citation unavailable. See the DOI link above.'; });

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(bibtex.textContent);
    copy.textContent = 'Copied';
    copyStatus.textContent = 'BibTeX copied.';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(bibtex);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copy.textContent = 'Text selected';
    copyStatus.textContent = 'BibTeX selected for manual copying.';
  }
  clearTimeout(resetCopy);
  resetCopy = setTimeout(() => { copy.textContent = 'Copy BibTeX'; }, 2400);
});

const navLinks = Array.from(nav.querySelectorAll('a[href^="#"]'));
const sections = navLinks.map(link => document.querySelector(link.hash));
let scheduledHighlight = false;

function updateHighlight() {
  let active = -1;
  for (const [index, section] of sections.entries()) {
    if (section.getBoundingClientRect().top <= 105) active = index;
  }
  for (const [index, link] of navLinks.entries()) {
    if (index === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  scheduledHighlight = false;
}

window.addEventListener('scroll', () => {
  if (scheduledHighlight) return;
  scheduledHighlight = true;
  requestAnimationFrame(updateHighlight);
}, { passive: true });
updateHighlight();
