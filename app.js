(function () {
  "use strict";

  var DATA = window.ROADMAP;
  if (!DATA) return;

  var Meta = DATA.meta || {};

  var stageById = {};
  DATA.stages.forEach(function (s) {
    stageById[s.id] = s;
  });
  var trackById = {};
  DATA.tracks.forEach(function (t) {
    trackById[t.id] = t;
  });

  /* Основная последовательность: нумерованные этапы. Исследования живут отдельно. */
  var MAIN_STAGES = DATA.stages.filter(function (s) {
    return !s.isResearch;
  });
  var RESEARCH_STAGES = DATA.stages.filter(function (s) {
    return s.isResearch;
  });
  var stageOrder = DATA.stages.map(function (s) {
    return s.id;
  });

  var state = {
    stage: "all",
    researchOnly: false,
    tracks: {},
    query: "",
    open: {},
    modalId: null,
  };

  var els = {
    board: window.document.getElementById("board"),
    nav: window.document.getElementById("stage-nav"),
    trackChips: window.document.getElementById("track-chips"),
    tracksBadge: window.document.getElementById("tracks-badge"),
    tracksDisclosure: window.document.getElementById("tracks-disclosure"),
    search: window.document.getElementById("search"),
    searchClear: window.document.getElementById("search-clear"),
    resultCount: window.document.getElementById("result-count"),
    resultLine: window.document.getElementById("result-line"),
    resultMeta: window.document.getElementById("result-meta"),
    reset: window.document.getElementById("reset-filters"),
    modal: window.document.getElementById("modal-backdrop"),
    modalTitle: window.document.getElementById("modal-title"),
    modalTags: window.document.getElementById("modal-tags"),
    modalBody: window.document.getElementById("modal-body"),
    modalClose: window.document.getElementById("modal-close"),
    noResults: window.document.getElementById("no-results"),
    datasetCount: window.document.getElementById("dataset-count"),
    orderChain: window.document.getElementById("order-chain"),
    orderNote: window.document.getElementById("order-note"),
    introLine: window.document.getElementById("intro-line"),
    honestyLine: window.document.getElementById("honesty-line"),
    honestyBody: window.document.getElementById("honesty-body"),
    honestyToggle: window.document.getElementById("honesty-toggle"),
    pageMain: window.document.querySelector("main"),
    pageHeader: window.document.querySelector("header.site-header"),
    siteFooter: window.document.querySelector("footer.site-footer"),
  };

  var lastFocused = null;
  var focusAfterRender = null;

  /* ---------- helpers ---------- */

  function el(tag, cls, text) {
    var n = window.document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function swatch(color) {
    var s = el("span", "swatch");
    s.style.setProperty("--swatch", color);
    return s;
  }

  function norm(s) {
    return String(s).toLowerCase().replace(/ё/g, "е");
  }

  function plural(n, one, few, many) {
    var tail = n % 100;
    if (tail >= 11 && tail <= 14) return n + " " + many;
    var last = n % 10;
    if (last === 1) return n + " " + one;
    if (last >= 2 && last <= 4) return n + " " + few;
    return n + " " + many;
  }

  function stageLabel(stage) {
    if (!stage) return "";
    return (stage.number ? stage.number + ". " : "") + stage.name;
  }

  function itemSearchText(item) {
    var stage = stageById[item.stage] || {};
    var track = trackById[item.track] || {};
    return norm(
      [
        item.title,
        item.goal,
        (item.criteria || []).join(" "),
        (item.sources || []).join(" "),
        (item.keywords || []).join(" "),
        item.id,
        item.verification,
        item.verificationNote,
        item.reuse,
        stage.name,
        track.name,
      ].join(" "),
    );
  }

  DATA.items.forEach(function (i) {
    i._search = itemSearchText(i);
  });
  DATA.items.sort(function (a, b) {
    var sa = stageOrder.indexOf(a.stage);
    var sb = stageOrder.indexOf(b.stage);
    if (sa !== sb) return sa - sb;
    return a.order - b.order;
  });

  function activeTrackCount() {
    var n = 0;
    for (var k in state.tracks) if (state.tracks[k]) n++;
    return n;
  }

  function matches(item) {
    if (state.researchOnly) {
      if (!(stageById[item.stage] || {}).isResearch) return false;
    } else if (state.stage !== "all" && item.stage !== state.stage) {
      return false;
    }
    if (activeTrackCount() > 0 && !state.tracks[item.track]) return false;
    if (state.query) {
      var q = norm(state.query).trim();
      if (q && item._search.indexOf(q) === -1) return false;
    }
    return true;
  }

  function visibleItems() {
    return DATA.items.filter(matches);
  }

  function isFiltered() {
    return (
      state.stage !== "all" || state.researchOnly || activeTrackCount() > 0 || state.query.length > 0
    );
  }

  function countByStage() {
    var out = {};
    DATA.items.forEach(function (i) {
      if (activeTrackCount() > 0 && !state.tracks[i.track]) return;
      if (state.query && i._search.indexOf(norm(state.query).trim()) === -1) return;
      out[i.stage] = (out[i.stage] || 0) + 1;
    });
    return out;
  }

  /* ---------- static copy ---------- */

  function buildHeaderCopy() {
    if (Meta.orderChain) els.orderChain.textContent = Meta.orderChain;
    if (Meta.orderNote) els.orderNote.textContent = Meta.orderNote;
    if (Meta.subtitle) els.introLine.textContent = Meta.subtitle;
    if (Meta.intro) els.honestyLine.title = Meta.intro;
    if (Meta.honesty) {
      var strong = els.honestyLine.querySelector("strong");
      if (strong) strong.textContent = Meta.honesty.split(".")[0] + ".";
    }
    if (els.honestyBody && Meta.honestyDetails) {
      els.honestyBody.textContent = "";
      Meta.honestyDetails.forEach(function (t) {
        els.honestyBody.appendChild(el("p", null, t));
      });
    }
    var researchCount = DATA.items.filter(function (i) {
      return (stageById[i.stage] || {}).isResearch;
    }).length;
    els.datasetCount.textContent =
      DATA.items.length +
      " пунктов · " +
      plural(MAIN_STAGES.length, "этап", "этапа", "этапов") +
      " · " +
      plural(researchCount, "исследование", "исследования", "исследований");
  }

  /* ---------- stage navigation ---------- */

  function buildNav() {
    els.nav.textContent = "";
    var tabs = DATA.stages.map(function (s) {
      return {
        id: s.id,
        research: !!s.isResearch,
        // The number lives in the .nav-num chip next to the label, so the label stays name-only.
        label: s.isResearch ? "Исследования" : s.name,
        count: 0,
      };
    });
    tabs.unshift({ id: "all", label: "Все этапы", count: DATA.items.length });

    tabs.forEach(function (t) {
      var b = el("button", "nav-btn");
      b.type = "button";
      b.dataset.nav = t.id;
      b.setAttribute("aria-pressed", "false");
      if (t.research) b.classList.add("is-research");
      if (t.id !== "all") {
        var st = stageById[t.id];
        if (st && st.number) b.appendChild(el("span", "nav-num", String(st.number)));
        if (st) b.appendChild(swatch(st.color));
      } else {
        b.appendChild(el("span", "nav-num nav-num-all", "·"));
      }
      b.appendChild(window.document.createTextNode(t.label));
      b.appendChild(el("span", "count"));
      b.addEventListener("click", function () {
        if (t.id === "research") {
          state.researchOnly = !state.researchOnly;
          state.stage = "all";
        } else {
          state.researchOnly = false;
          state.stage = t.id;
        }
        render();
      });
      els.nav.appendChild(b);
    });
  }

  function updateNav() {
    var counts = countByStage();
    Array.prototype.forEach.call(els.nav.querySelectorAll(".nav-btn"), function (btn) {
      var id = btn.dataset.nav;
      var on;
      if (id === "all") on = !state.researchOnly && state.stage === "all";
      else if (id === "research") on = state.researchOnly;
      else on = !state.researchOnly && state.stage === id;
      var countNode = btn.querySelector(".count");
      countNode.textContent = String(
        id === "all"
          ? DATA.items.filter(function (i) {
              return state.tracks[i.track] || activeTrackCount() === 0;
            }).filter(function (i) {
              return !state.query || i._search.indexOf(norm(state.query).trim()) !== -1;
            }).length
          : counts[id] || 0,
      );
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  /* ---------- track chips ---------- */

  function buildTrackChips() {
    els.trackChips.textContent = "";
    DATA.tracks.forEach(function (t) {
      var b = el("button", "chip");
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      b.dataset.track = t.id;
      b.appendChild(swatch(t.color));
      b.appendChild(window.document.createTextNode(t.name));
      b.addEventListener("click", function () {
        state.tracks[t.id] = !state.tracks[t.id];
        render();
      });
      els.trackChips.appendChild(b);
    });
  }

  function buildReuse() {
    var grid = window.document.getElementById("reuse-grid");
    if (!grid) return;
    grid.textContent = "";
    (DATA.reuse || []).forEach(function (r) {
      var item = el("div", "reuse-item");
      var h = el("h3", null, r.title);
      var badge = el("span", "reuse-state", r.state);
      badge.dataset.s = r.state;
      h.appendChild(badge);
      item.appendChild(h);
      item.appendChild(el("p", null, r.text));
      if (r.source) item.appendChild(el("div", "reuse-src", "Источник: " + r.source));
      grid.appendChild(item);
    });
  }

  /* ---------- cards ---------- */

  function verificationTag(item) {
    var v = el("span", "tag tag-verify", item.verification);
    v.dataset.v = item.verification;
    v.title = item.verificationNote || item.verification;
    return v;
  }

  function card(item) {
    var article = el("article", "card");
    article.dataset.id = item.id;
    if (item.first) article.classList.add("is-first");
    if (state.open[item.id]) article.classList.add("is-open");

    var top = el("div", "card-top");
    top.appendChild(verificationTag(item));
    if (item.experimental) top.appendChild(el("span", "tag tag-exp", "эксперимент"));
    if (item.strategic) top.appendChild(el("span", "tag tag-strategic", "стратегическая цель"));
    article.appendChild(top);

    article.appendChild(el("h4", "card-title", item.title));
    if (item.first) article.appendChild(el("div", "card-first", "Первый шаг"));
    article.appendChild(el("p", "card-goal", item.goal));

    var foot = el("div", "card-foot");
    var toggle = el("button", "details-toggle");
    toggle.type = "button";
    toggle.dataset.toggleFor = item.id;
    toggle.setAttribute("aria-expanded", state.open[item.id] ? "true" : "false");
    toggle.textContent = state.open[item.id] ? "Свернуть" : "Подробнее";
    toggle.addEventListener("click", function () {
      state.open[item.id] = !state.open[item.id];
      // The board is rebuilt, so the clicked node dies. Focus the equivalent control afterwards.
      focusAfterRender = { id: item.id };
      render();
    });
    var openBtn = el("button", "modal-btn", "Открыть");
    openBtn.type = "button";
    openBtn.addEventListener("click", function () {
      openModal(item, openBtn);
    });
    foot.appendChild(toggle);
    foot.appendChild(openBtn);
    article.appendChild(foot);

    var details = el("div", "card-details");
    details.appendChild(listBlock("Критерии приёмки", item.criteria));
    details.appendChild(listBlock("Источники", item.sources, "src-list"));
    if (item.reuse) details.appendChild(detailsBlock("Что переиспользуем", item.reuse));
    if (item.verificationNote) {
      details.appendChild(detailsBlock("Статус проверки", item.verification + ". " + item.verificationNote));
    }
    article.appendChild(details);

    return article;
  }

  function detailsBlock(title, text) {
    var d = el("div", "d-block");
    d.appendChild(el("h4", null, title));
    d.appendChild(el("p", null, text));
    return d;
  }

  function listBlock(title, arr, cls) {
    var d = el("div", "d-block");
    d.appendChild(el("h4", null, title));
    var ul = el("ul", cls || null);
    (arr || []).forEach(function (t) {
      ul.appendChild(el("li", null, t));
    });
    d.appendChild(ul);
    return d;
  }

  /* ---------- stage sections ---------- */

  function stageSection(stage, items) {
    var sec = el("section", "stage");
    sec.id = stage.id;
    sec.style.setProperty("--stage-color", stage.color);
    sec.dataset.stage = stage.id;
    if (stage.isResearch) sec.classList.add("stage-research");

    var head = el("header", "stage-head");
    var titleRow = el("div", "stage-title-row");
    if (stage.number) titleRow.appendChild(el("span", "stage-num", String(stage.number)));
    else titleRow.appendChild(el("span", "stage-num stage-num-research", "≈"));
    var h3 = el("h3", null, stage.name);
    titleRow.appendChild(h3);
    if (!stage.isResearch) titleRow.appendChild(el("span", "stage-count", plural(items.length, "пункт", "пункта", "пунктов")));
    head.appendChild(titleRow);

    if (stage.purpose) head.appendChild(el("p", "stage-purpose", stage.purpose));
    sec.appendChild(head);

    if (stage.exitCriterion) {
      var crit = el("div", "stage-exit");
      crit.appendChild(el("span", "stage-exit-label", "Критерий перехода"));
      crit.appendChild(el("span", "stage-exit-text", stage.exitCriterion));
      sec.appendChild(crit);
    }

    if (items.length === 0) {
      sec.appendChild(el("div", "stage-empty", isFiltered() ? "Нет совпадений в этом этапе" : "Пусто"));
    } else {
      var grid = el("div", "card-grid");
      items.forEach(function (i) {
        grid.appendChild(card(i));
      });
      sec.appendChild(grid);
    }
    return sec;
  }

  function render() {
    var items = visibleItems();
    els.board.textContent = "";
    els.board.hidden = items.length === 0;

    var showAll = !state.researchOnly && state.stage === "all";
    MAIN_STAGES.forEach(function (s) {
      var inStage = items.filter(function (i) {
        return i.stage === s.id;
      });
      if (!showAll && state.stage !== s.id) return;
      if (showAll && inStage.length === 0) return;
      els.board.appendChild(stageSection(s, inStage));
    });

    /* Исследования вне последовательности и вне нумерации. */
    var researchItems = items.filter(function (i) {
      return (stageById[i.stage] || {}).isResearch;
    });
    var showResearch = state.researchOnly || researchItems.length > 0 || state.stage === "all";
    if (showResearch) {
      RESEARCH_STAGES.forEach(function (s) {
        var inResearch = researchItems.filter(function (i) {
          return i.stage === s.id;
        });
        if (!state.researchOnly && inResearch.length === 0) return;
        els.board.appendChild(stageSection(s, inResearch));
      });
    }

    els.noResults.hidden = items.length !== 0;
    // The count lives in a nested <strong>, so set the label and value separately.
    // Replacing resultLine.textContent would detach that <strong> and empty the count.
    els.resultLine.firstChild.nodeValue = isFiltered() ? "Показано: " : "Всего: ";
    els.resultCount.textContent = isFiltered()
      ? items.length + " из " + DATA.items.length
      : String(DATA.items.length);
    els.reset.classList.toggle("is-visible", isFiltered());
    els.searchClear.classList.toggle("is-visible", state.query.length > 0);
    els.tracksDisclosure.classList.toggle("has-active", activeTrackCount() > 0);

    var active = activeTrackCount();
    if (active > 0) {
      els.tracksBadge.hidden = false;
      els.tracksBadge.textContent = String(active);
    } else {
      els.tracksBadge.hidden = true;
      els.tracksBadge.textContent = "";
    }

    Array.prototype.forEach.call(els.trackChips.querySelectorAll(".chip"), function (c) {
      var on = !!state.tracks[c.dataset.track];
      c.classList.toggle("is-on", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    });

    updateNav();

    if (focusAfterRender) {
      restoreFocus(focusAfterRender);
    }
  }

  function restoreFocus(target) {
    focusAfterRender = null;
    var node = els.board.querySelector('[data-toggle-for="' + target.id + '"]');
    if (node) node.focus();
  }

  /* ---------- modal ---------- */

  function focusablesIn(root) {
    var sel = "button, [href], input, select, textarea, summary, [tabindex]:not([tabindex='-1'])";
    var nodes = root.querySelectorAll(sel);
    return Array.prototype.filter.call(nodes, function (n) {
      if (n.disabled) return false;
      if (n.getAttribute("aria-hidden") === "true") return false;
      return true;
    });
  }

  function setBackgroundInert(on) {
    // Keep the dialog and its backdrop reachable; everything else in the page is out of tab order.
    [els.pageMain, els.pageHeader, els.siteFooter].forEach(function (node) {
      if (!node) return;
      if (on) node.setAttribute("inert", "");
      else node.removeAttribute("inert");
    });
  }

  function trapTab(e) {
    var list = focusablesIn(els.modal);
    if (list.length === 0) {
      e.preventDefault();
      els.modalClose.focus();
      return;
    }
    var first = list[0];
    var last = list[list.length - 1];
    var active = window.document.activeElement;
    var inside = active && els.modal.contains(active);
    if (!inside) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
      return;
    }
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function openModal(item, trigger) {
    lastFocused = trigger || window.document.activeElement;
    state.modalId = item.id;
    els.modalTitle.textContent = item.title;
    els.modalTags.textContent = "";
    var st = stageById[item.stage];
    if (st) {
      var stTag = el("span", "tag");
      stTag.appendChild(swatch(st.color));
      stTag.appendChild(window.document.createTextNode(stageLabel(st)));
      els.modalTags.appendChild(stTag);
    }
    var tr = trackById[item.track];
    if (tr) {
      var trTag = el("span", "tag");
      trTag.appendChild(swatch(tr.color));
      trTag.appendChild(window.document.createTextNode(tr.name));
      els.modalTags.appendChild(trTag);
    }
    if (item.experimental) els.modalTags.appendChild(el("span", "tag tag-exp", "эксперимент"));
    if (item.strategic) els.modalTags.appendChild(el("span", "tag tag-strategic", "стратегическая цель"));
    els.modalTags.appendChild(verificationTag(item));

    els.modalBody.textContent = "";
    els.modalBody.appendChild(detailsBlock("Цель", item.goal));
    els.modalBody.appendChild(listBlock("Критерии приёмки", item.criteria));
    els.modalBody.appendChild(listBlock("Источники", item.sources, "src-list modal-src"));
    if (item.reuse) els.modalBody.appendChild(detailsBlock("Что переиспользуем", item.reuse));
    els.modalBody.appendChild(
      detailsBlock("Статус проверки", item.verificationNote || "Нет дополнительных оговорок."),
    );

    els.modal.classList.add("is-open");
    els.modal.setAttribute("aria-hidden", "false");
    setBackgroundInert(true);
    window.document.body.style.overflow = "hidden";
    els.modalClose.focus();
  }

  function closeModal() {
    els.modal.classList.remove("is-open");
    els.modal.setAttribute("aria-hidden", "true");
    setBackgroundInert(false);
    window.document.body.style.overflow = "";
    state.modalId = null;
    if (lastFocused && lastFocused.focus) lastFocused.focus();
    lastFocused = null;
  }

  els.modalClose.addEventListener("click", closeModal);
  els.modal.addEventListener("click", function (e) {
    if (e.target === els.modal) closeModal();
  });
  window.document.addEventListener("keydown", function (e) {
    if (state.modalId && e.key === "Tab") {
      trapTab(e);
      return;
    }
    if (e.key === "Escape" && state.modalId) {
      e.preventDefault();
      closeModal();
    }
    if (e.key === "/" && !state.modalId) {
      var tag = (window.document.activeElement && window.document.activeElement.tagName) || "";
      if (tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        els.search.focus();
      }
    }
  });

  /* ---------- search & filters ---------- */

  els.search.addEventListener("input", function () {
    state.query = els.search.value;
    render();
  });
  els.searchClear.addEventListener("click", function () {
    state.query = "";
    els.search.value = "";
    els.search.focus();
    render();
  });
  els.reset.addEventListener("click", function () {
    state.stage = "all";
    state.researchOnly = false;
    state.tracks = {};
    state.query = "";
    els.search.value = "";
    render();
  });

  if (els.honestyToggle) {
    els.honestyToggle.addEventListener("click", function (e) {
      var details = window.document.getElementById("about-statuses");
      if (!details) return;
      e.preventDefault();
      details.open = true;
      details.querySelector("summary").focus();
    });
  }

  /* ---------- boot ---------- */

  buildHeaderCopy();
  buildNav();
  buildTrackChips();
  buildReuse();
  render();
})();
