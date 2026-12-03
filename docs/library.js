(() => {
  "use strict";

  const app = document.querySelector("#library-app");
  if (!app) return;

  const source = new URL("data/papers.json", document.currentScript.src);
  const styles = ["neutral", "model", "runtime", "hardware", "physical", "evaluation"];
  const primaryLayers = ["1", "2", "3", "4"];
  const pageSize = 8;

  function escape(value) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value).replace(/[&<>"']/g, character => entities[character]);
  }

  function inTopic(paper, topic) {
    return paper.topics.some(key => key === topic || key.startsWith(topic + "."));
  }

  function normalize(text) {
    return text.toLowerCase().replace(/[\u2010-\u2015]/g, "-").trim();
  }

  async function start() {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`Literature catalog could not load (${response.status})`);
    const { taxonomy, papers } = await response.json();
    const layers = new Map(taxonomy.map(layer => [layer.id, layer]));
    const names = new Map();
    for (const layer of taxonomy) {
      names.set(layer.id, layer.title);
      for (const group of layer.groups) {
        names.set(group.id, group.title);
        for (const child of group.children) names.set(child.id, child.title);
      }
    }

    const searchText = new Map(papers.map(paper => [
      paper.id,
      normalize([
        paper.title, paper.id, paper.year, paper.venue, paper.stage, ...paper.tags,
        ...paper.topics.flatMap(topic => [names.get(topic), names.get(topic.split(".")[0])]),
      ].join(" ")),
    ]));
    const years = [...new Set(papers.map(paper => paper.year).filter(Boolean))].sort((a, b) => b - a);
    const state = { selection: "", query: "", year: "", limit: pageSize };
    window.initSurveyTimeline?.(taxonomy, papers);

    app.innerHTML = `
      <div class="paper-library">
        <aside class="paper-tree" aria-label="Browse by topic">
          <h3>Survey taxonomy</h3>
          <div class="paper-tree-nodes"></div>
        </aside>
        <div class="paper-browser">
          <div class="paper-searchbar">
            <label>
              <span>Search literature</span>
              <input type="search" placeholder="Title, topic, or keyword" autocomplete="off">
            </label>
            <label>
              <span>Year</span>
              <select>
                <option value="">All years</option>
                ${years.map(year => `<option value="${year}">${year}</option>`).join("")}
              </select>
            </label>
          </div>
          <div class="paper-summary">
            <p class="paper-count" role="status"></p>
            <button type="button" class="paper-clear">Clear filters</button>
          </div>
          <div class="paper-results"></div>
          <button type="button" class="paper-more">Show more papers</button>
        </div>
      </div>`;

    const tree = app.querySelector(".paper-tree-nodes");
    const results = app.querySelector(".paper-results");
    const count = app.querySelector(".paper-count");
    const input = app.querySelector("input");
    const yearSelect = app.querySelector("select");
    const more = app.querySelector(".paper-more");
    const clear = app.querySelector(".paper-clear");
    document.querySelectorAll("[data-library-total]").forEach(node => {
      node.textContent = papers.length;
    });

    function button(id, title, number, svgClass = "", expanded = null) {
      return `<button type="button" data-topic="${id}" class="paper-tree-node ${svgClass}"
          aria-pressed="${state.selection === id}"
          ${expanded === null ? "" : `aria-expanded="${expanded}"`}>
        <span class="paper-node-title">${escape(title)}</span>
        <span class="paper-node-count">${number}</span>
      </button>`;
    }

    function drawTree(matches) {
      const nodeCount = id => matches.filter(paper => inTopic(paper, id)).length;
      function branch(layer) {
        const active = state.selection.split(".")[0] === layer.id;
        return `<li class="paper-tree-branch topic-${styles[Number(layer.id)]}">
          ${button(layer.id, layer.title, nodeCount(layer.id), "paper-layer", active)}
          ${active ? `<ul>
            ${layer.groups.map(group => {
              const expanded = state.selection === group.id || state.selection.startsWith(group.id + ".");
              return `<li>
                ${button(group.id, group.title, nodeCount(group.id), "paper-group", group.children.length ? expanded : null)}
                ${expanded && group.children.length ? `<ul>
                  ${group.children.map(child =>
                    `<li>${button(child.id, child.title, nodeCount(child.id), "paper-leaf")}</li>`
                  ).join("")}
                </ul>` : ""}
              </li>`;
            }).join("")}
          </ul>` : ""}
        </li>`;
      }

      tree.innerHTML = `
        ${button("", "All literature", matches.length, "paper-all")}
        <ul class="paper-tree-layers">
          ${primaryLayers.filter(id => layers.has(id)).map(id => branch(layers.get(id))).join("")}
        </ul>
        <ul class="paper-tree-secondary">
          ${taxonomy.filter(layer => !primaryLayers.includes(layer.id)).map(branch).join("")}
        </ul>`;
    }

    function paperCard(paper) {
      const topics = paper.topics.filter(topic => !state.selection ||
        topic === state.selection || topic.startsWith(state.selection + "."));
      const topic = topics[0] || paper.topics[0];
      const layer = topic.split(".")[0];
      const metadata = [paper.year, paper.venue].filter(Boolean).join(" · ");
      const labels = { paper: "Paper", pdf: "PDF", code: "Code", project: "Project" };
      const resources = Object.entries(paper.links).map(([kind, href]) =>
        `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${labels[kind]} <span aria-hidden="true">↗</span></a>`
      ).join("");
      return `<article class="paper-card topic-${styles[Number(layer)]}">
        <div class="paper-card-meta">
          <span class="paper-card-category">${escape(names.get(layer))}</span>
          ${metadata ? `<span>${escape(metadata)}</span>` : ""}
        </div>
        <h4><a href="${escape(paper.links.paper)}" target="_blank" rel="noopener noreferrer">${escape(paper.title)}</a></h4>
        <p>${escape(names.get(topic))}</p>
        <div class="paper-card-footer">
          <div class="paper-tags">${paper.tags.slice(0, 3).map(tag => `<span>${escape(tag)}</span>`).join("")}</div>
          <div class="paper-links">${resources}</div>
        </div>
      </article>`;
    }

    function render() {
      const words = normalize(state.query).split(/\s+/).filter(Boolean);
      const matches = papers.filter(paper =>
        (!state.year || String(paper.year) === state.year) &&
        words.every(word => searchText.get(paper.id).includes(word))
      );
      const visible = state.selection ? matches.filter(paper => inTopic(paper, state.selection)) : matches;
      drawTree(matches);
      count.textContent = `${visible.length} ${visible.length === 1 ? "entry" : "entries"}${state.selection ? " · " + names.get(state.selection) : ""}`;
      results.innerHTML = visible.length
        ? visible.slice(0, state.limit).map(paperCard).join("")
        : '<p class="paper-empty">No entries match these filters.</p>';
      more.hidden = state.limit >= visible.length;
      clear.hidden = !(state.query || state.year || state.selection);
    }

    function applyHashFilters() {
      const params = new URLSearchParams(location.hash.split("?")[1]);
      const topic = params.get("topic");
      const layer = params.get("layer");
      const year = params.get("year");
      state.selection = names.has(topic) ? topic : layers.has(layer) ? layer : "";
      state.year = years.includes(Number(year)) ? year : "";
      const paperId = params.get("paper");
      state.query = searchText.has(paperId) ? paperId : "";
      input.value = state.query;
      yearSelect.value = state.year;
    }

    function syncHash() {
      const topic = state.selection;
      const branch = topic.split(".")[0];
      const params = new URLSearchParams();
      if (branch) params.set("layer", branch);
      if (topic && topic !== branch) params.set("topic", topic);
      if (state.year) params.set("year", state.year);
      const hash = "#literature" + (params.size ? "?" + params : "");
      history.replaceState(null, "", hash);
    }

    function loadHash() {
      if (!location.hash.startsWith("#literature")) return;
      applyHashFilters();
      state.limit = pageSize;
      render();
      if (location.hash.startsWith("#literature?")) {
        document.getElementById("literature")?.scrollIntoView({ block: "start" });
      }
    }

    tree.addEventListener("click", event => {
      const control = event.target.closest("[data-topic]");
      if (!control) return;
      const topic = control.dataset.topic;
      const parent = topic.split(".").slice(0, -1).join(".");
      state.selection = state.selection === topic ? parent : topic;
      state.limit = pageSize;
      syncHash();
      render();
      const target = [...tree.querySelectorAll("[data-topic]")].find(node => node.dataset.topic === topic);
      target?.focus({ preventScroll: true });
    });

    input.addEventListener("input", () => {
      state.query = input.value;
      state.limit = pageSize;
      render();
    });
    yearSelect.addEventListener("change", () => {
      state.year = yearSelect.value;
      state.limit = pageSize;
      syncHash();
      render();
    });
    more.addEventListener("click", () => {
      const previous = state.limit;
      state.limit += pageSize;
      render();
      results.children[previous]?.querySelector("h4 a")?.focus();
    });
    clear.addEventListener("click", () => {
      state.selection = "";
      state.query = "";
      state.year = "";
      state.limit = pageSize;
      input.value = "";
      yearSelect.value = "";
      syncHash();
      render();
      input.focus();
    });
    window.addEventListener("hashchange", loadHash);
    if (location.hash.startsWith("#literature")) applyHashFilters();
    render();
    if (location.hash.startsWith("#literature?")) {
      document.getElementById("literature")?.scrollIntoView({ block: "start" });
    }
  }

  app.innerHTML = '<p class="paper-empty" role="status">Loading literature…</p>';
  start().catch(error => {
    console.error(error);
    app.innerHTML = `<p class="paper-empty" role="status">
      The catalog could not load. <a href="https://github.com/zhengzihaoPKU/Awesome-Embodied-Trustworthy-Execution">Browse the reading list on GitHub</a>.
    </p>`;
  });
})();
