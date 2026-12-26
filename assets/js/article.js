// Behaviour for posts using `layout: article` or `essay`. The page is complete without
// this script; it adds animated jumps, the table of contents' scroll tracking,
// margin footnotes, citation previews and figure zoom.
(function () {
  var page = document.querySelector(".article-page");
  if (!page) return;

  var body = page.querySelector(".article-body");
  // The right-hand column: the post details, or an empty margin in an essay.
  var meta = page.querySelector(".article-meta, .article-margin");
  var toc = page.querySelector(".article-toc");
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function targetOf(link) {
    var id = decodeURIComponent(link.getAttribute("href").slice(1));
    return id ? document.getElementById(id) : null;
  }

  function isHeading(el) {
    return /^H[1-6]$/.test(el.tagName);
  }

  function inView(el) {
    var rect = el.getBoundingClientRect();
    var top = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    return rect.top >= top && rect.bottom <= window.innerHeight;
  }

  // ---- Animated jumps ------------------------------------------------------
  // Links within the page scroll to their target instead of cutting to it.
  // Headings go to the top of the window; a footnote or reference is centred
  // and flashed, and is left where it is if it is already on screen.

  page.addEventListener("click", function (event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest('a[href^="#"]');
    var target = link && targetOf(link);
    if (!target) return;

    event.preventDefault();
    var heading = isHeading(target);
    if (heading || !inView(target)) {
      target.scrollIntoView({
        behavior: reducedMotion.matches ? "auto" : "smooth",
        block: heading ? "start" : "center",
      });
    }
    if (!heading) {
      target.classList.remove("is-flashed");
      void target.offsetWidth; // restart the animation if it is already running
      target.classList.add("is-flashed");
    }
    history.pushState(null, "", "#" + target.id);
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  });

  // ---- Table of contents ---------------------------------------------------

  if (toc) {
    var entries = Array.prototype.map
      .call(toc.querySelectorAll('a[href^="#"]'), function (link) {
        return { link: link, target: targetOf(link), section: link.closest(".article-toc > ol > li") };
      })
      .filter(function (entry) {
        return entry.target;
      });
    var current = null;

    // A long list scrolls inside its pinned column; bring the current entry
    // back into view when it has moved out of it.
    var revealTimer = null;
    var reveal = function () {
      if (!current) return;
      var box = toc.getBoundingClientRect();
      var rect = current.link.getBoundingClientRect();
      if (rect.top < box.top) toc.scrollTop -= box.top - rect.top + 12;
      else if (rect.bottom > box.bottom) toc.scrollTop += rect.bottom - box.bottom + 12;
    };

    // The current entry is the last heading to have passed the line a jump
    // scrolls headings to. Before the first heading, nothing is current.
    var track = function () {
      var line = entries.length ? (parseFloat(getComputedStyle(entries[0].target).scrollMarginTop) || 0) + 8 : 0;
      var next = null;
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].target.getBoundingClientRect().top > line) break;
        next = entries[i];
      }
      // Short final sections never reach the line, so the end of the page
      // counts as the last one.
      var atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (atEnd && entries.length) next = entries[entries.length - 1];
      if (next === current) return;

      if (current) {
        current.link.classList.remove("is-active");
        current.link.removeAttribute("aria-current");
        if (!next || next.section !== current.section) current.section.classList.remove("is-current");
      }
      if (next) {
        next.link.classList.add("is-active");
        next.link.setAttribute("aria-current", "location");
        next.section.classList.add("is-current");
      }
      current = next;
      // Wait for the subsections to finish opening and closing (0.25s).
      clearTimeout(revealTimer);
      revealTimer = setTimeout(reveal, 300);
    };

    var tracking = false;
    window.addEventListener(
      "scroll",
      function () {
        if (tracking) return;
        tracking = true;
        requestAnimationFrame(function () {
          tracking = false;
          track();
        });
      },
      { passive: true }
    );
    toc.classList.add("is-tracking");
    track();

    // In a single column the list folds behind a button (see _article.scss).
    var list = toc.querySelector("ol");
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "article-toc-toggle";
    toggle.textContent = "Contents";
    toggle.setAttribute("aria-expanded", "false");
    toc.insertBefore(toggle, list);
    toc.classList.add("is-collapsible");

    var setOpen = function (open) {
      toc.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", function () {
      setOpen(!toc.classList.contains("is-open"));
    });
    list.addEventListener("click", function (event) {
      if (event.target.closest("a")) setOpen(false);
    });
  }

  // ---- Margin footnotes ----------------------------------------------------
  // With the right margin showing, each footnote moves beside the line that
  // refers to it, below the post details and below the note before it.

  var notes = Array.prototype.map
    .call(body.querySelectorAll(".footnotes li[id]"), function (note) {
      return { note: note, mark: document.getElementById(note.id.replace("fn:", "fnref:")) };
    })
    .filter(function (entry) {
      return entry.mark;
    });

  function placeNotes() {
    var bodyRect = body.getBoundingClientRect();
    var metaRect = meta.getBoundingClientRect();
    // An essay's margin is whatever the text column leaves, which can be too
    // narrow to read a note in.
    var inMargin = metaRect.left >= bodyRect.right && metaRect.width >= 180;
    body.classList.toggle("has-margin-notes", inMargin);

    var floor = metaRect.bottom - bodyRect.top + 24;
    notes.forEach(function (entry) {
      var style = entry.note.style;
      if (!inMargin) {
        style.top = style.left = style.width = "";
        return;
      }
      var top = Math.max(entry.mark.getBoundingClientRect().top - bodyRect.top, floor);
      style.top = top + "px";
      style.left = metaRect.left - bodyRect.left + "px";
      style.width = metaRect.width + "px";
      floor = top + entry.note.offsetHeight + 16;
    });
  }

  if (notes.length && meta) {
    var placing = false;
    var schedulePlace = function () {
      if (placing) return;
      placing = true;
      requestAnimationFrame(function () {
        placing = false;
        placeNotes();
      });
    };
    placeNotes();
    window.addEventListener("resize", schedulePlace);
    // Images, web fonts and math all change the article's height as they load.
    if (window.ResizeObserver) new ResizeObserver(schedulePlace).observe(body);
    else window.addEventListener("load", schedulePlace);
  }

  // ---- Citation previews ---------------------------------------------------
  // Hovering a citation number shows its entry from the reference list.

  if (window.matchMedia("(hover: hover)").matches) {
    var popover = null;
    var hideTimer = null;

    var hide = function () {
      hideTimer = setTimeout(function () {
        if (popover) popover.classList.remove("is-open");
      }, 120);
    };

    var show = function (link) {
      var reference = targetOf(link);
      if (!reference) return;
      clearTimeout(hideTimer);
      if (!popover) {
        popover = document.createElement("div");
        popover.className = "article-popover";
        popover.setAttribute("role", "tooltip");
        popover.addEventListener("mouseenter", function () {
          clearTimeout(hideTimer);
        });
        popover.addEventListener("mouseleave", hide);
        document.body.appendChild(popover);
      }
      popover.innerHTML = reference.innerHTML;

      // Centred under the number, kept inside the window, and flipped above
      // the line when there is no room below. Measured from the corner so the
      // window edge cannot squeeze it.
      popover.style.left = popover.style.top = "0";
      var rect = link.getBoundingClientRect();
      var width = popover.offsetWidth;
      var height = popover.offsetHeight;
      var left = rect.left + rect.width / 2 - width / 2;
      left = Math.max(16, Math.min(left, document.documentElement.clientWidth - width - 16));
      var below = rect.bottom + 8 + height <= window.innerHeight;
      var top = below ? rect.bottom + 8 : rect.top - 8 - height;
      popover.style.left = left + window.scrollX + "px";
      popover.style.top = top + window.scrollY + "px";
      popover.classList.add("is-open");
    };

    body.addEventListener("mouseover", function (event) {
      var link = event.target.closest(".article-cite a");
      if (link) show(link);
    });
    body.addEventListener("mouseout", function (event) {
      if (event.target.closest(".article-cite a")) hide();
    });
    body.addEventListener("focusin", function (event) {
      var link = event.target.closest(".article-cite a");
      if (link) show(link);
    });
    body.addEventListener("focusout", function (event) {
      if (event.target.closest(".article-cite a")) hide();
    });
    // Following the citation jumps to the full entry, so the preview is done.
    body.addEventListener("click", function (event) {
      if (popover && event.target.closest(".article-cite a")) popover.classList.remove("is-open");
    });
  }

  // ---- Math ----------------------------------------------------------------
  // Keeps punctuation on the same line as the inline math it follows, so a
  // line never starts with a stray comma.

  if (window.MathJax && window.MathJax.startup) {
    window.MathJax.startup.promise.then(function () {
      body.querySelectorAll('mjx-container:not([display="true"])').forEach(function (math) {
        var next = math.nextSibling;
        var marks = next && next.nodeType === Node.TEXT_NODE && /^[,.;:!?)\]]+/.exec(next.data);
        if (!marks) return;
        var group = document.createElement("span");
        group.style.whiteSpace = "nowrap";
        math.parentNode.insertBefore(group, math);
        group.appendChild(math);
        group.appendChild(document.createTextNode(marks[0]));
        next.data = next.data.slice(marks[0].length);
      });
    });
  }

  // ---- Figure zoom ---------------------------------------------------------

  if (window.mediumZoom) {
    window.mediumZoom(body.querySelectorAll("figure img"), {
      margin: 24,
      background: "rgba(255, 255, 255, 0.96)",
    });
  }
})();
