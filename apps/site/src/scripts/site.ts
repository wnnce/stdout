/** Enhancements loaded on every page. Each one is a no-op when its markup is absent. */
import { enhanceCode } from "./copy";
import { setupHeatmap } from "./heatmap";
import { enhanceImages } from "./images";
import { setupMobileMenu } from "./menu";
import { setupNotices } from "./notices";
import { setupPostPreview } from "./post-preview";
import { setupScrollChrome } from "./scroll";
import { setupSearch } from "./search";
import { setupStaleNotices } from "./stale";
import { setupTheme } from "./theme";
import { setupToc } from "./toc";
import { setupWaveBg } from "./wave-bg";
import { enhanceZoom, setupZoom } from "./zoom";

setupTheme();
setupScrollChrome();
setupToc();
setupMobileMenu();
setupHeatmap();
setupNotices();
setupPostPreview();
setupSearch();
setupStaleNotices();
setupWaveBg();
setupZoom();
enhanceCode(document);
enhanceImages(document);
enhanceZoom(document);
