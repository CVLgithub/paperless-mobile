/**
 * Script that runs inside the PDF WebView (plain browser JS, kept as a string
 * because Metro cannot ship a file into the WebView). The page itself is a
 * small shell: once it posts `boot`, React Native injects pdf.js and the
 * document in chunks (`window.__pvPut(part, chunk)`, see `partScripts`) and
 * then calls `window.__pvStart(config)`. Android cannot load one page of
 * several megabytes (it stays blank), so nothing big goes through the HTML.
 *
 * - out: `boot`, `ready`, `rendered`, `page`, `find`, `interact`, `error` (see `PdfViewerMessage`)
 * - in:  `window.__pv.cmd({ type: 'find' | 'findClose' | 'insets', ... })` (see `PdfViewerCommand`)
 *
 * Layout: pages fill the width with no border; pinch zoom and
 * double tap are handled here (the WebView's own zoom is off) and redraw the
 * pages sharply. Never zooms out below the width of the page.
 *
 * Must not contain backticks or dollar-brace sequences (it lives in a
 * template literal).
 */
export const VIEWER_RUNTIME = String.raw`
(function () {
  'use strict';
  var config = {};
  var post = function (message) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    } catch (e) {
      // not inside React Native (tests)
    }
  };
  var reportError = function (error) {
    var message = error && error.message ? error.message : String(error);
    post({ type: 'error', message: message, name: error && error.name ? String(error.name) : '' });
  };
  window.addEventListener('error', function (event) {
    reportError(event.error || event.message);
  });
  window.addEventListener('unhandledrejection', function (event) {
    reportError(event.reason);
  });
  // no native page zoom: pinch is handled below and re-renders the pages
  document.addEventListener('gesturestart', function (event) { event.preventDefault(); });
  document.addEventListener('gesturechange', function (event) { event.preventDefault(); });

  var root = document.documentElement.style;
  var applyColors = function (colors) {
    root.setProperty('--pv-canvas', colors.canvas || 'transparent');
    root.setProperty('--pv-hl', colors.highlight || 'transparent');
    root.setProperty('--pv-hl-active', colors.highlightActive || 'transparent');
  };

  var container = document.getElementById('viewerContainer');
  var insets = { top: 0, bottom: 0 };
  var applyInsets = function (next) {
    var top = Math.max(0, Number(next.top) || 0);
    var bottom = Math.max(0, Number(next.bottom) || 0);
    var delta = top - insets.top;
    insets = { top: top, bottom: bottom };
    root.setProperty('--pv-top', top + 'px');
    root.setProperty('--pv-bottom', bottom + 'px');
    // keep the reading position when the top padding changes (full screen)
    if (delta !== 0 && container.scrollTop > 0) container.scrollTop += delta;
  };

  var blobUrl = function (code) {
    return URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  };
  var base64ToBytes = function (base64) {
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(base64);
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };
  var FIND_STATES = ['found', 'notFound', 'wrapped', 'pending'];

  // Runs at the top of the pdf.js worker. Safari has no ImageDecoder (WebCodecs),
  // so pdf.js would decode JPEG scans in JavaScript: seconds per page. Stand in
  // with the browser's own decoder (createImageBitmap). pdf.js only asks for
  // baseline gray/RGB JPEGs; ones with an EXIF rotation are refused here and
  // stay with the pdf.js decoder, because PDF ignores EXIF and the browser may not.
  function installImageDecoder() {
    if (typeof globalThis.ImageDecoder !== 'undefined' || typeof globalThis.createImageBitmap !== 'function') return;
    var exifRotated = function (bytes) {
      var i = 2;
      while (i + 10 <= bytes.length && bytes[i] === 0xff) {
        var marker = bytes[i + 1];
        if (marker === 0xda || marker === 0xd9) return false;
        if (marker === 0xe1 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66) {
          var tiff = i + 10;
          var little = bytes[tiff] === 0x49;
          var read16 = function (o) {
            return little ? bytes[o] | (bytes[o + 1] << 8) : (bytes[o] << 8) | bytes[o + 1];
          };
          var read32 = function (o) {
            return little
              ? (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0
              : ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
          };
          var ifd = tiff + read32(tiff + 4);
          var count = ifd + 2 <= bytes.length ? read16(ifd) : 0;
          for (var k = 0; k < count; k++) {
            var entry = ifd + 2 + k * 12;
            if (entry + 12 > bytes.length) break;
            if (read16(entry) === 0x0112) return read16(entry + 8) !== 1;
          }
          return false;
        }
        i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
      }
      return false;
    };
    globalThis.ImageDecoder = class {
      static isTypeSupported(type) {
        return Promise.resolve(type === 'image/jpeg');
      }
      constructor(init) {
        this.data = init.data;
        this.type = init.type;
      }
      async decode() {
        if (exifRotated(this.data)) throw new Error('JPEG with EXIF orientation');
        return { image: await createImageBitmap(new Blob([this.data], { type: this.type })) };
      }
      close() {
        this.data = null;
      }
    };
  }

  async function main() {
    var take = function (name) {
      var text = parts[name].join('');
      parts[name] = [];
      return text;
    };
    var pdfjsLib = await import(blobUrl(take('lib')));
    globalThis.pdfjsLib = pdfjsLib;
    pdfjsLib.GlobalWorkerOptions.workerSrc = blobUrl('(' + installImageDecoder.toString() + ')();\n' + take('worker'));
    var viewerLib = await import(blobUrl(take('viewer')));
    var data = base64ToBytes(take('pdf'));
    if (!data.length) throw new Error('no document');

    var eventBus = new viewerLib.EventBus();
    var linkService = new viewerLib.PDFLinkService({ eventBus: eventBus });
    var findController = new viewerLib.PDFFindController({ eventBus: eventBus, linkService: linkService });
    var viewer = new viewerLib.PDFViewer({
      container: container,
      viewer: document.getElementById('viewer'),
      eventBus: eventBus,
      linkService: linkService,
      findController: findController,
      removePageBorders: true,
      textLayerMode: 1,
      annotationMode: pdfjsLib.AnnotationMode.ENABLE,
      maxCanvasPixels: config.maxCanvasPixels || 8388608,
    });
    linkService.setViewer(viewer);

    var pdf = await pdfjsLib.getDocument({
      data: data,
      isEvalSupported: false,
      enableXfa: false,
      useSystemFonts: true,
      // native JPEG decoding (see installImageDecoder); pdf.js leaves it off in Chrome by default
      isImageDecoderSupported: true,
    }).promise;
    var pages = pdf.numPages;

    // ---- scale ---------------------------------------------------------------
    var pagesReady = false;
    // Pages fill the width. Scans often differ by a few percent in size: fit the
    // widest page that is close to the current one, so none sticks out sideways
    // (a landscape page among portrait ones may). pdf.js' own "page-width" ends
    // up 1 px short (it rounds page sizes down), so aim a quarter pixel wider.
    var fitted = true;
    var fitScale = function () {
      var current = viewer.getPageView(Math.max(0, viewer.currentPageNumber - 1));
      if (!current || !current.width) return viewer.currentScale;
      var base = current.width / current.scale;
      var widest = base;
      for (var i = 0; i < viewer.pagesCount; i++) {
        var view = viewer.getPageView(i);
        if (!view || !view.width) continue;
        var width = view.width / view.scale;
        if (width > widest && width <= base * 1.15) widest = width;
      }
      return (container.clientWidth + 0.25) / widest;
    };
    var fitWidth = function () {
      fitted = true;
      var scale = fitScale();
      if (Math.abs(scale - viewer.currentScale) > 1e-6) viewer.currentScaleValue = String(scale);
    };
    var maxScale = function () {
      return Math.min(10, fitScale() * 6);
    };
    var zoomTo = function (target, origin, drawingDelay) {
      var current = viewer.currentScale;
      if (!current || Math.abs(target - current) < 0.01) return;
      fitted = false;
      viewer.updateScale({ scaleFactor: target / current, origin: origin, drawingDelay: drawingDelay });
    };
    var settle = function () {
      if (viewer.currentScale <= fitScale() * 1.03) fitWidth();
    };

    eventBus.on('pagesinit', function () {
      fitWidth();
      pagesReady = true;
      post({ type: 'ready', pages: pages });
    });
    // until now every page had the size of page 1
    eventBus.on('pagesloaded', function () {
      if (fitted) fitWidth();
    });
    var firstRender = true;
    eventBus.on('pagerendered', function () {
      if (!firstRender) return;
      firstRender = false;
      post({ type: 'rendered' });
    });
    var lastPagePost = 0;
    var pageTimer = null;
    var postPage = function () {
      pageTimer = null;
      lastPagePost = Date.now();
      post({ type: 'page', page: viewer.currentPageNumber, pages: pages });
    };
    eventBus.on('updateviewarea', function () {
      if (pageTimer) return;
      var wait = Math.max(0, 200 - (Date.now() - lastPagePost));
      pageTimer = setTimeout(postPage, wait);
    });
    new ResizeObserver(function () {
      if (!pagesReady) return;
      if (fitted || viewer.currentScale < fitScale()) fitWidth();
    }).observe(container);

    // ---- touch: pinch, double tap -------------------------------------------
    var pinch = null;
    var pinchEndedAt = -1000;
    var tapStart = null;
    var lastTap = null;
    var lastInteract = 0;
    var distance = function (a, b) {
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
    };
    // tap timing uses event.timeStamp (when the finger moved), not the time the
    // event is handled: while a zoomed page redraws, events arrive late
    container.addEventListener('touchstart', function (event) {
      var now = event.timeStamp;
      if (Date.now() - lastInteract > 400) {
        lastInteract = Date.now();
        post({ type: 'interact' });
      }
      if (event.touches.length === 2 && pagesReady) {
        event.preventDefault();
        pinch = { start: distance(event.touches[0], event.touches[1]), scale: viewer.currentScale };
        tapStart = null;
      } else if (event.touches.length > 2) {
        pinch = null;
      } else if (event.touches.length === 1) {
        var t = event.touches[0];
        tapStart = { x: t.clientX, y: t.clientY, time: now };
      }
    }, { passive: false });
    container.addEventListener('touchmove', function (event) {
      if (tapStart && event.touches.length === 1) {
        var t = event.touches[0];
        if (Math.hypot(t.clientX - tapStart.x, t.clientY - tapStart.y) > 10) tapStart = null;
      }
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      var a = event.touches[0];
      var b = event.touches[1];
      var fit = fitScale();
      var target = pinch.scale * (distance(a, b) / pinch.start);
      target = Math.max(fit * 0.9, Math.min(maxScale(), target));
      zoomTo(target, [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2], 400);
    }, { passive: false });
    var touchEnd = function (event) {
      if (pinch && event.touches.length < 2) {
        pinch = null;
        pinchEndedAt = event.timeStamp;
        settle();
        return;
      }
      if (event.type !== 'touchend' || event.touches.length !== 0 || !tapStart) return;
      var t = event.changedTouches[0];
      var now = event.timeStamp;
      var isTap = now - tapStart.time < 300 && now - pinchEndedAt > 300;
      tapStart = null;
      if (!isTap) {
        lastTap = null;
        return;
      }
      if (lastTap && now - lastTap.time < 320 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 40) {
        lastTap = null;
        event.preventDefault();
        var fit = fitScale();
        if (viewer.currentScale > fit * 1.05) {
          fitWidth();
        } else {
          zoomTo(Math.min(maxScale(), fit * 2.5), [t.clientX, t.clientY], -1);
        }
        return;
      }
      lastTap = { time: now, x: t.clientX, y: t.clientY };
    };
    container.addEventListener('touchend', touchEnd, { passive: false });
    container.addEventListener('touchcancel', touchEnd, { passive: false });

    // ---- find ------------------------------------------------------------------
    var find = { state: null, current: 0, total: 0, query: '' };
    var postFind = function () {
      post({ type: 'find', state: find.state, current: find.current, total: find.total, query: find.query });
    };
    eventBus.on('updatefindcontrolstate', function (event) {
      find.state = FIND_STATES[event.state] || null;
      if (event.matchesCount) {
        find.current = event.matchesCount.current || 0;
        find.total = event.matchesCount.total || 0;
      }
      find.query = typeof event.rawQuery === 'string' ? event.rawQuery : find.query;
      postFind();
    });
    eventBus.on('updatefindmatchescount', function (event) {
      if (!event.matchesCount) return;
      find.current = event.matchesCount.current || 0;
      find.total = event.matchesCount.total || 0;
      postFind();
    });
    // pdf.js puts a hit 50 px below the top edge; move it into the part that
    // the floating buttons, the search bar and the keyboard leave visible
    var scrollMatchIntoView = findController.scrollMatchIntoView.bind(findController);
    findController.scrollMatchIntoView = function (args) {
      var selected = findController.selected;
      var willScroll = findController._scrollMatches && args && args.element &&
        args.pageIndex === selected.pageIdx && args.matchIndex === selected.matchIdx;
      scrollMatchIntoView(args);
      if (!willScroll) return;
      var box = args.element.getBoundingClientRect();
      var frame = container.getBoundingClientRect();
      var visibleTop = insets.top;
      var visibleBottom = Math.max(visibleTop + box.height, container.clientHeight - insets.bottom);
      var wanted = visibleTop + (visibleBottom - visibleTop) * 0.35;
      container.scrollTop += box.top - frame.top - wanted;
      if (container.scrollWidth > container.clientWidth) {
        container.scrollLeft += box.left + box.width / 2 - frame.left - container.clientWidth / 2;
      }
    };

    window.__pv = {
      cmd: function (command) {
        if (!command || typeof command.type !== 'string') return;
        if (command.type === 'insets') {
          applyInsets(command);
        } else if (command.type === 'find') {
          eventBus.dispatch('find', {
            source: null,
            type: command.again ? 'again' : '',
            query: String(command.query || ''),
            caseSensitive: false,
            entireWord: false,
            highlightAll: true,
            findPrevious: Boolean(command.previous),
            matchDiacritics: false,
          });
        } else if (command.type === 'findClose') {
          find = { state: null, current: 0, total: 0, query: '' };
          eventBus.dispatch('findbarclose', { source: null });
        }
      },
    };
    // commands sent before pdf.js was ready (insets arrive early)
    var queued = window.__pvQueue || [];
    window.__pvQueue = null;
    queued.forEach(window.__pv.cmd);

    viewer.setDocument(pdf);
    linkService.setDocument(pdf, null);
  }

  // pdf.js and the document arrive in pieces, then the start signal
  var parts = { lib: [], worker: [], viewer: [], pdf: [] };
  var started = false;
  window.__pvPut = function (name, chunk) {
    if (!started && parts[name]) parts[name].push(String(chunk));
  };
  window.__pvStart = function (next) {
    if (started) return;
    started = true;
    config = next || {};
    applyColors(config.colors || {});
    applyInsets(config.insets || {});
    main().catch(reportError);
  };
  window.__pvQueue = [];
  window.__pv = {
    cmd: function (command) {
      if (command && command.type === 'insets') applyInsets(command);
      else if (window.__pvQueue) window.__pvQueue.push(command);
    },
  };
  post({ type: 'boot' });
})();
`;
