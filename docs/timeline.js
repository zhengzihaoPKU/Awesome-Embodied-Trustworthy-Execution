(() => {
  'use strict';

  const selectedSource = new URL('data/timeline.json', document.currentScript.src);
  const fullSource = new URL('data/timeline-full.json', document.currentScript.src);
  const layers = [
    { id: '1', name: 'Model software', role: 'Propose actions', tone: 'model' },
    { id: '2', name: 'Runtime systems', role: 'Schedule and release', tone: 'runtime' },
    { id: '3', name: 'Computing hardware', role: 'Execute workloads', tone: 'hardware' },
    { id: '4', name: 'Physical execution', role: 'Act and observe', tone: 'physical' },
  ];

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(className, text, label) {
    const control = element('button', className, text);
    control.type = 'button';
    if (label) control.setAttribute('aria-label', label);
    return control;
  }

  function link(className, text, url) {
    const anchor = element('a', className, text);
    anchor.href = url;
    return anchor;
  }

  function drawBranches(canvas, sheet) {
    const width = sheet.clientWidth;
    const height = sheet.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    context.lineCap = 'round';
    const boundary = sheet.getBoundingClientRect();
    const headers = [...sheet.querySelectorAll('.tree-heading[data-layer]')];

    headers.forEach((header, index) => {
      const box = header.getBoundingClientRect();
      const x = box.left - boundary.left + box.width / 2;
      const top = sheet.querySelector('.tree-headings').offsetHeight;
    sheet.style.setProperty('--tree-header-height', `${top}px`);
      const length = height - top - 12;
      const direction = index % 2 === 0 ? 1 : -1;
      const trunkX = y => x + direction * 6 * Math.sin((y - top) / length * 2.75 * Math.PI);
      const color = getComputedStyle(header).getPropertyValue('--tree-color').trim();
      context.strokeStyle = color;
      context.fillStyle = color;
      context.globalAlpha = .7;
      context.lineWidth = 1.75;
      context.beginPath();
      context.moveTo(x, top);
      for (let step = 1; step <= length; step += 2) context.lineTo(trunkX(top + step), top + step);
      context.stroke();
      context.beginPath();
      context.arc(trunkX(top + length), top + length, 3, 0, 2 * Math.PI);
      context.fill();

      for (const node of sheet.querySelectorAll(`.tree-work[data-layer="${header.dataset.layer}"]`)) {
        const rect = node.getBoundingClientRect();
        const y = (rect.top + rect.bottom) / 2 - boundary.top;
        const branchX = trunkX(y);
        const left = rect.left - boundary.left;
        const right = rect.right - boundary.left;
        const end = right <= x + 1 ? right : left;
        context.globalAlpha = node.getAttribute('aria-pressed') === 'true' ? 1 : .62;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(branchX, y + 6);
        context.bezierCurveTo(branchX, y, end, y, end, y);
        context.stroke();
      }
    });
    context.globalAlpha = 1;
  }

  async function init(taxonomy, papers) {
    const root = document.querySelector('#timeline-app');
    if (!root) return;
    async function load(url) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Timeline could not load (${response.status})`);
      return response.json();
    }
    const [fullRecords, selectedRecords] = await Promise.all([load(fullSource), load(selectedSource)]);
    const catalog = new Map(papers.map(paper => [paper.id, paper]));
    const topics = new Map();
    for (const layer of taxonomy) {
      topics.set(layer.id, layer.title);
      for (const group of layer.groups) {
        topics.set(group.id, group.title);
        for (const child of group.children) topics.set(child.id, child.title);
      }
    }
    const fullWorks = fullRecords.filter(record => catalog.has(record.id));
    const selectedWorks = selectedRecords.filter(record => catalog.has(record.id));
    const firstYear = Math.min(...fullWorks.map(work => work.year));
    const eras = [...new Set(fullWorks.map(work => Math.max(2022, work.year)))].sort((a, b) => a - b);
    const eraLabel = year => year === 2022 && firstYear < year ? `${firstYear}–${year}` : String(year);
    let focus = '';
    let showSelected = false;
    let zoom = 1;
    let selected = null;

    const frame = element('div', 'tree-frame');
    const toolbar = element('div', 'tree-toolbar');
    const filters = element('div', 'tree-filters');
    filters.setAttribute('role', 'group');
    filters.setAttribute('aria-label', 'Focus a system layer');
    const controls = element('div', 'tree-controls');
    const viewControls = element('div', 'tree-view-controls');
    viewControls.setAttribute('role', 'group');
    viewControls.setAttribute('aria-label', 'Timeline coverage');
    const allWorks = button('tree-view-button', 'All works');
    const highlights = button('tree-view-button', 'Highlights');
    allWorks.setAttribute('aria-pressed', 'true');
    highlights.setAttribute('aria-pressed', 'false');
    viewControls.append(allWorks, highlights);
    const yearSelect = element('select', 'tree-year');
    yearSelect.setAttribute('aria-label', 'Jump to publication year');
    const defaultOption = element('option', '', 'All years');
    defaultOption.value = '';
    yearSelect.append(defaultOption);
    for (const era of eras) {
      const option = element('option', '', eraLabel(era));
      option.value = String(era);
      yearSelect.append(option);
    }
    const minus = button('tree-control', '−', 'Zoom out');
    const plus = button('tree-control', '+', 'Zoom in');
    const fit = button('tree-control tree-fit', 'Fit', 'Reset zoom');
    const level = element('output', 'tree-scale');
    controls.append(viewControls, yearSelect, minus, level, plus, fit);
    toolbar.append(filters, controls);

    const viewport = element('div', 'tree-viewport');
    viewport.tabIndex = 0;
    viewport.setAttribute('aria-label', 'Scrollable timeline. Plus and minus zoom, zero resets zoom.');
    const sheet = element('div', 'tree-sheet');
    const canvas = element('canvas', 'tree-branches');
    canvas.setAttribute('aria-hidden', 'true');
    viewport.append(sheet);
    const detail = element('div', 'tree-detail');
    detail.setAttribute('aria-live', 'polite');
    frame.append(toolbar, viewport, detail);
    const note = element('p', 'tree-note');
    note.setAttribute('aria-live', 'polite');
    root.replaceChildren(frame, note);

    const filterButtons = new Map();
    for (const layer of [{ id: '', name: 'All layers', tone: 'all' }, ...layers]) {
      const pick = button(`tree-filter tree-${layer.tone}`, layer.name);
      pick.setAttribute('aria-pressed', String(focus === layer.id));
      pick.addEventListener('click', () => {
        focus = layer.id;
        if (selected && focus && selected.layer !== focus) selectWork(null);
        for (const [id, control] of filterButtons) control.setAttribute('aria-pressed', String(id === focus));
        render();
        jumpToYear();
      });
      filterButtons.set(layer.id, pick);
      filters.append(pick);
    }

    function updateScale() {
      sheet.style.setProperty('--tree-scale', zoom);
      level.textContent = `${Math.round(zoom * 100)}%`;
      minus.disabled = zoom <= 1;
      plus.disabled = zoom >= 2;
      requestAnimationFrame(() => drawBranches(canvas, sheet));
    }

    function setZoom(value) {
      const before = sheet.clientWidth;
      const center = (viewport.scrollLeft + viewport.clientWidth / 2) / before;
      zoom = Math.max(1, Math.min(2, value));
      updateScale();
      viewport.scrollLeft = Math.max(0, center * sheet.clientWidth - viewport.clientWidth / 2);
    }

    function jumpToYear() {
      const band = yearSelect.value && sheet.querySelector(`[data-era="${yearSelect.value}"]`);
      for (const row of sheet.querySelectorAll('.tree-band')) row.classList.toggle('tree-current-era', row === band);
      viewport.scrollTop = band ? band.offsetTop - sheet.querySelector('.tree-headings').offsetHeight : 0;
    }

    function showDetail() {
      if (!selected) {
        detail.replaceChildren(element('p', '', 'Select a work to see its full title and paper link.'));
        return;
      }
      const paper = catalog.get(selected.id);
      const layer = layers.find(item => item.id === selected.layer);
      const topic = paper.topics.find(id => id === layer.id || id.startsWith(`${layer.id}.`));
      const body = element('div', 'tree-detail-body');
      const metadata = [layer.name, topics.get(topic), paper.year, paper.venue].filter(Boolean);
      body.append(element('p', 'tree-detail-meta', [...new Set(metadata)].join(' · ')), element('h3', '', paper.title));
      const actions = element('div', 'tree-detail-actions');
      if (paper.links.paper) {
        const paperLink = link('button small primary', 'Read paper ↗', paper.links.paper);
        paperLink.target = '_blank';
        paperLink.rel = 'noopener noreferrer';
        actions.append(paperLink);
      }
      const query = new URLSearchParams({ layer: selected.layer, paper: paper.id });
      actions.append(link('button small', 'Find in catalog ↓', `#literature?${query}`));
      detail.replaceChildren(body, actions);
    }

    function selectWork(work) {
      selected = work;
      for (const control of sheet.querySelectorAll('.tree-work')) {
        control.setAttribute('aria-pressed', String(control.dataset.paper === selected?.id && control.dataset.layer === selected?.layer));
      }
      showDetail();
      drawBranches(canvas, sheet);
    }

    function render() {
      const displayed = layers.filter(layer => !focus || layer.id === focus);
      const works = (showSelected ? selectedWorks : fullWorks).filter(work => !focus || work.layer === focus);
      const unique = new Set(works.map(work => work.id)).size;
      const summary = unique === works.length ? `${unique} works` : `${unique} works · ${works.length} nodes`;
      note.textContent = `${summary}. ${unique < works.length ? 'Cross-layer works can appear on more than one branch.' : 'Years follow the literature catalog.'}`;
      sheet.classList.toggle('tree-dense', !showSelected);
      sheet.classList.toggle('tree-focused', Boolean(focus));
      sheet.style.setProperty('--tree-count', displayed.length);
      const heading = element('div', 'tree-headings');
      heading.append(element('span', 'tree-year-axis', 'Year'));
      for (const layer of displayed) {
        const title = element('div', `tree-heading tree-${layer.tone}`);
        title.dataset.layer = layer.id;
        title.append(element('strong', '', layer.name), element('span', '', layer.role));
        heading.append(title);
      }
      const bands = eras.map(era => {
        const band = element('div', 'tree-band');
        band.dataset.era = era;
        const stamp = element('div', 'tree-era');
        stamp.append(element('span', '', eraLabel(era)));
        band.append(stamp);
        for (const layer of displayed) {
          const lane = element('div', `tree-cell tree-${layer.tone}`);
          const entries = works.filter(work => work.layer === layer.id && Math.max(2022, work.year) === era);
          for (const work of entries) {
            const paper = catalog.get(work.id);
            const control = button('tree-work', '', `${work.label}, ${work.year}: ${paper.title}`);
            control.dataset.paper = work.id;
            control.dataset.layer = layer.id;
            control.title = paper.title;
            control.setAttribute('aria-pressed', String(selected?.id === work.id && selected?.layer === work.layer));
            control.append(element('strong', '', work.label), element('small', '', String(work.year)));
            control.addEventListener('click', () => {
              selectWork(work);
              if (window.matchMedia('(max-width: 760px)').matches) detail.scrollIntoView({ block: 'nearest' });
            });
            lane.append(control);
          }
          band.append(lane);
        }
        return band;
      });
      sheet.replaceChildren(canvas, heading, ...bands);
      updateScale();
    }

    function setCoverage(value) {
      showSelected = value;
      allWorks.setAttribute('aria-pressed', String(!value));
      highlights.setAttribute('aria-pressed', String(value));
      if (value && selected && !selectedWorks.some(work => work.id === selected.id && work.layer === selected.layer)) {
        selectWork(null);
      }
      render();
      jumpToYear();
    }

    allWorks.addEventListener('click', () => setCoverage(false));
    highlights.addEventListener('click', () => setCoverage(true));
    yearSelect.addEventListener('change', jumpToYear);
    minus.addEventListener('click', () => setZoom(zoom - .25));
    plus.addEventListener('click', () => setZoom(zoom + .25));
    fit.addEventListener('click', () => setZoom(1));
    viewport.addEventListener('keydown', event => {
      if (event.target !== viewport) return;
      if (!['+', '=', '-', '0'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === '0') setZoom(1);
      else setZoom(zoom + (event.key === '-' ? -.25 : .25));
    });
    new ResizeObserver(() => drawBranches(canvas, sheet)).observe(sheet);
    render();
    showDetail();
  }

  window.initSurveyTimeline = (taxonomy, papers) => {
    init(taxonomy, papers).catch(error => {
      console.error(error);
      const root = document.querySelector('#timeline-app');
      root?.replaceChildren(element('p', 'tree-note', 'Interactive timeline unavailable. Open the complete figure below.'));
    });
  };
})();
