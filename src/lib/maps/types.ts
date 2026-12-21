/** What the browser receives for one interactive map (already validated and resolved on the server). */
export interface MapItemBase {
  name: string;
  /** Group the item belongs to ("Città", "Regni"...): the map offers a show/hide button per tag. */
  tag: string;
  color: string;
  /** Site-relative or https URL of the page this item opens; undefined if none or not visible. */
  url?: string;
  note?: string;
}
export interface MapMarker extends MapItemBase {
  x: number;
  y: number;
  /** Id from lib/maps/icons.ts */
  icon: string;
}
export interface MapRegion extends MapItemBase {
  fillColor?: string;
  points: { x: number; y: number }[];
}
export interface MapLayer {
  label: string;
  url: string;
}
export interface MapConfig {
  width: number;
  height: number;
  /** Extra zoom-out levels allowed beyond "fit to screen". */
  zoomOut: number;
  layers: MapLayer[];
  markers: MapMarker[];
  regions: MapRegion[];
  /** Tags in display order, only those that have at least one visible item. */
  markerTags: string[];
  regionTags: string[];
}

export const DEFAULT_MARKER_TAG = "Luoghi";
export const DEFAULT_REGION_TAG = "Regioni";
