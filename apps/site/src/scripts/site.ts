/** Enhancements loaded on every page. Each one is a no-op when its markup is absent. */
import { enhanceCode } from "./copy";
import { setupDrawer } from "./drawer";
import { setupHeatmap } from "./heatmap";
import { enhanceImages } from "./images";
import { setupNotices } from "./notices";
import { setupSearch } from "./search";
import { setupTheme } from "./theme";
import { setupToc } from "./toc";
import { enhanceZoom, setupZoom } from "./zoom";

setupTheme();
setupDrawer();
setupHeatmap();
setupNotices();
setupSearch();
setupZoom();
setupToc();
enhanceCode(document);
enhanceImages(document);
enhanceZoom(document);
