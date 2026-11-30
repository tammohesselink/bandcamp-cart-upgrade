export const PLAYER_CSS = `
#bcp-wrapper {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 2147483647;
  font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: #333;
  box-sizing: border-box;
  /* The open queue only fills the right third, leaving a transparent strip
     beside it that would otherwise swallow clicks meant for the page. */
  pointer-events: none;
}

#bcp-wrapper > * {
  pointer-events: auto;
}

/* Batchcamp (github.com/hyphmongo/batchcamp) floats its download and
   select-all buttons 1rem above the bottom, lifted only for Bandcamp's own
   player via an inline style. Lift them above this player instead; the
   !important is needed to beat that inline bottom. */
.bc-download-btn,
.bc-download-wrapper,
.bc-select-all-btn,
.bc-select-all-wrapper {
  bottom: calc(var(--bcp-covered-height, 0px) + 1rem) !important;
}

#bcp-collapse-btn {
  position: absolute;
  /* 1px down so the tab covers the panel's top border below it. */
  top: 1px;
  right: 16px;
  transform: translateY(-100%);
  background: #fff;
  border: 1px solid #ccc;
  border-bottom: none;
  color: #777;
  cursor: pointer;
  padding: 3px 9px;
  font-family: inherit;
  font-size: 11px;
  border-radius: 4px 4px 0 0;
  line-height: 1.4;
  transition: color 0.15s;
}

#bcp-collapse-btn:hover {
  color: #333;
}

#bcp-wrapper.bcp-collapsed #bcp-queue,
#bcp-wrapper.bcp-collapsed #bcp-tempo-panel,
#bcp-wrapper.bcp-collapsed #bcp-bar {
  display: none;
}

#bcp-wrapper * {
  box-sizing: border-box;
}

#bcp-queue {
  background: #fff;
  border-top: 1px solid #ccc;
  border-left: 1px solid #ccc;
  max-height: 300px;
  overflow-y: auto;
  display: none;
  width: 33.333%;
  margin-left: auto;
}

#bcp-queue.bcp-visible {
  display: block;
}

.bcp-queue-item {
  display: flex;
  align-items: center;
  padding: 8px 16px;
  gap: 10px;
  cursor: pointer;
  border-bottom: 1px solid #f0f0f0;
  transition: background 0.1s;
  user-select: none;
}

.bcp-queue-item:hover {
  background: #f5f5f5;
}

.bcp-queue-item.bcp-active {
  background: #eaf6fa;
  border-left: 3px solid #1da0c3;
  padding-left: 13px;
}

.bcp-queue-item.bcp-unplayable {
  opacity: 0.45;
  cursor: default;
}

.bcp-queue-num {
  color: #aaa;
  font-size: 11px;
  min-width: 20px;
  text-align: right;
}

.bcp-queue-text {
  flex-grow: 1;
  min-width: 0;
}

.bcp-queue-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #333;
}

.bcp-queue-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #888;
  font-size: 11px;
  margin-top: 1px;
}

.bcp-no-stream {
  color: #c94c4c;
  font-size: 11px;
  white-space: nowrap;
  flex-shrink: 0;
}

/* Three shared lines across the 50px-high bar: titles and the playlist status
   along the top, the artist, transport and side controls through the middle,
   and the cart links, playlist switch and seek bar along the bottom. The
   controls have no borders: the play button is the only solid shape, and a
   control that is switched on turns blue. */
#bcp-bar {
  background: #fff;
  border-top: 1px solid #ccc;
  display: flex;
  align-items: stretch;
  padding: 6px 16px 6px 10px;
  gap: 24px;
}

#bcp-artwork {
  width: 50px;
  height: 50px;
  object-fit: cover;
  flex-shrink: 0;
  align-self: center;
  background: #eee;
}

.bcp-track-info {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  width: 220px;
  flex-shrink: 0;
}

.bcp-release-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  line-height: 17px;
  color: #333;
  text-decoration: none;
}

.bcp-release-title[href]:hover {
  text-decoration: underline;
}

.bcp-track-artist {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 15px;
  color: #333;
}

.bcp-center {
  display: flex;
  align-items: center;
  gap: 16px;
  flex: 1 1 auto;
  min-width: 0;
}

/* Previous, play and next together, in front of the track. */
.bcp-transport {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

/* Track title and time above the seek bar, lowered so their tops line up with
   the top of the play button; the seek bar stays on the bottom line. */
.bcp-progress {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: 17px 18px;
  align-self: stretch;
  align-content: space-between;
  align-items: center;
  row-gap: 4px;
  padding-top: 3px;
  flex: 1 1 auto;
  min-width: 0;
}

.bcp-track-row {
  line-height: 17px;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.bcp-track-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  color: #333;
  text-decoration: none;
}

.bcp-track-title[href]:hover {
  text-decoration: underline;
}

.bcp-time {
  flex-shrink: 0;
  font-size: 12px;
  color: #333;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.bcp-btn {
  background: none;
  border: none;
  color: #777;
  cursor: pointer;
  padding: 6px 8px;
  border-radius: 4px;
  font-family: inherit;
  font-size: 16px;
  line-height: 1;
  transition: color 0.15s, border-color 0.15s;
}

.bcp-btn:hover:not(:disabled) {
  color: #333;
}

.bcp-btn:disabled {
  color: #ddd;
  cursor: default;
}

/* A toggle that is switched on: Master Tempo, the open queue, reversed order. */
.bcp-btn.bcp-toggle-on,
.bcp-btn.bcp-toggle-on:hover:not(:disabled) {
  color: #1da0c3;
}

.bcp-btn.bcp-control-unavailable,
.bcp-btn.bcp-control-unavailable:hover {
  color: #ccc;
  cursor: default;
}

.bcp-icon-button {
  padding: 4px;
  font-size: 20px;
}

/* The small bar buttons take clicks a little past their edges: as far up and
   down as the bar allows, and sideways up to half the gap to their neighbours. */
.bcp-nav-btn,
.bcp-icon-button,
.bcp-tempo-btn {
  position: relative;
}

.bcp-nav-btn::before,
.bcp-icon-button::before,
.bcp-tempo-btn::before {
  content: '';
  position: absolute;
  inset: -6px -3px;
}

.bcp-tempo-btn::before {
  inset: -10px -1px;
}

.bcp-icon {
  display: block;
  width: 1em;
  height: 1em;
  fill: currentColor;
}

.bcp-btn-play {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  padding: 0;
  font-size: 20px;
  color: #fff;
  background: #333;
  border-radius: 4px;
  transition: background 0.15s;
}

.bcp-btn-play .bcp-icon {
  width: 24px;
  height: 24px;
}

.bcp-btn-play:hover:not(:disabled) {
  color: #fff;
  background: #000;
}

.bcp-btn-play:disabled {
  color: #fff;
  background: #ccc;
}

.bcp-nav-btn {
  padding: 4px;
  font-size: 20px;
}

.bcp-spinner {
  display: inline-block;
  box-sizing: border-box;
  width: 1em;
  height: 1em;
  vertical-align: middle;
  border: 2px solid rgba(0, 0, 0, 0.15);
  border-top-color: #333;
  border-radius: 50%;
  animation: bcp-spin 0.8s linear infinite;
}

@keyframes bcp-spin {
  to { transform: rotate(360deg); }
}

/* --bcp-fill is set from script to how far the thumb is along. */
input[type=range].bcp-range {
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  margin: 0;
  border-radius: 2px;
  background: linear-gradient(to right, #999 var(--bcp-fill, 0%), #e2e2e2 var(--bcp-fill, 0%));
  cursor: pointer;
  outline: none;
  border: none;
}

input[type=range].bcp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #555;
  cursor: pointer;
}

input[type=range].bcp-seek {
  grid-column: 1;
  width: 100%;
  height: 8px;
  border-radius: 0;
  background: linear-gradient(to right, #aaa var(--bcp-fill, 0%), #e6e6e6 var(--bcp-fill, 0%));
}

/* The seek bar, or the waveform drawn in its place, with a spinner beside the
   seek bar while the waveform loads. */
.bcp-seek-row {
  grid-column: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 100%;
}

.bcp-seek-row > input[type=range].bcp-seek {
  flex: 1 1 auto;
  min-width: 0;
}

.bcp-seek-row > [hidden] {
  display: none !important;
}

.bcp-waveform-loading {
  flex-shrink: 0;
  font-size: 11px;
}

/* A taller row for the waveform, while it is on, so the bar keeps its height
   between loading (seek bar) and loaded (waveform). */
.bcp-progress.bcp-waveform-on {
  grid-template-rows: 17px 26px;
  row-gap: 3px;
}

.bcp-waveform {
  --bcp-waveform-played: #1da0c3;
  --bcp-waveform-hover: #8fd0e1;
  --bcp-waveform-future: #c4c4c4;
  display: block;
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  height: 100%;
  cursor: pointer;
  outline: none;
}

.bcp-waveform:focus-visible {
  outline: 1px dotted #1da0c3;
  outline-offset: 2px;
}

input[type=range].bcp-seek::-webkit-slider-thumb {
  width: 5px;
  height: 12px;
  border-radius: 1px;
  background: #333;
}

/* The transparent border makes the slider clickable 20px high, while it is
   still drawn 4px high with 2px round ends. */
input[type=range].bcp-tempo {
  width: 96px;
  height: 20px;
  flex-shrink: 0;
  border-block: 8px solid transparent;
  border-radius: 2px / 10px;
  background-clip: padding-box;
}

/* Set further off than the bar's other gaps, so the seek bar and the tempo
   controls don't run into each other. */
.bcp-side {
  display: flex;
  align-self: center;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-left: 24px;
}

.bcp-tempo-area {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  margin-right: 8px;
}

.bcp-tempo-label {
  color: #777;
  font-size: 11px;
  white-space: nowrap;
  flex-shrink: 0;
  margin-right: 6px;
}

.bcp-tempo-btn {
  font-size: 11px;
  padding: 4px 5px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* Wide enough for "+100.0%", so the slider doesn't move as the value changes. */
.bcp-tempo-reset-btn {
  min-width: 52px;
  margin-left: 4px;
}

/* Wide enough for "~188.8 BPM", so the controls beside it don't move. */
.bcp-bpm-btn {
  min-width: 72px;
  margin-left: 4px;
  border: 1px solid #ddd;
}

.bcp-bpm-btn.bcp-bpm-kept {
  border-color: #1da0c3;
}

/* Sits right above the bar, beside the queue when both are open. */
#bcp-tempo-panel {
  display: none;
  width: 380px;
  max-width: 100%;
  margin-left: auto;
  padding: 10px 16px 12px;
  background: #fff;
  border-top: 1px solid #ccc;
  border-left: 1px solid #ccc;
  font-size: 12px;
}

#bcp-tempo-panel.bcp-visible {
  display: block;
}

.bcp-tempo-panel-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}

.bcp-tempo-panel-heading {
  font-weight: bold;
  font-size: 13px;
}

.bcp-tempo-panel-track {
  flex: 1;
  min-width: 0;
  color: #888;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bcp-tempo-panel-close {
  font-size: 12px;
  padding: 2px 4px;
}

.bcp-tempo-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
}

.bcp-tempo-row-label {
  width: 72px;
  flex-shrink: 0;
  color: #777;
}

.bcp-bpm-input {
  width: 68px;
  padding: 3px 5px;
  border: 1px solid #ccc;
  border-radius: 3px;
  font: inherit;
  font-variant-numeric: tabular-nums;
  background: #fff;
  color: inherit;
}

.bcp-bpm-input:disabled {
  background: #f5f5f5;
}

.bcp-tempo-unit,
.bcp-tempo-percent {
  color: #888;
  font-variant-numeric: tabular-nums;
}

.bcp-tempo-panel-btn {
  font-size: 12px;
  padding: 4px 7px;
  border: 1px solid #ddd;
  white-space: nowrap;
}

.bcp-tap-btn {
  min-width: 56px;
  touch-action: manipulation;
}

.bcp-tap-btn:active {
  background: #eaf6fa;
}

.bcp-tap-readout {
  font-variant-numeric: tabular-nums;
}

.bcp-tempo-note {
  margin: 0 0 4px 78px;
  color: #999;
  font-size: 11px;
}

.bcp-tempo-note:empty {
  display: none;
}

.bcp-tempo-note-inline {
  color: #999;
  font-size: 11px;
}

.bcp-queue-bpm {
  flex-shrink: 0;
  min-width: 40px;
  text-align: right;
  color: #888;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

/* Cut short, rather than widening the playlist column, when it is longer than
   the switch below it; the full text is in its tooltip. Selectable, unlike the
   switch around it, so an error can be copied. */
.bcp-status {
  user-select: text;
  font-size: 11px;
  line-height: 17px;
  color: #999;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  contain: inline-size;
}

.bcp-status-loading {
  color: #1da0c3;
}

.bcp-status-error {
  color: #c94c4c;
}

.bcp-status-warn {
  color: #b7791f;
}

.bcp-reverse-slot {
  display: flex;
}

.bcp-reverse-slot:empty {
  display: none;
}

.bcp-cart-play-btn {
  background: none;
  border: none;
  cursor: pointer;
  color: #1da0c3;
  font-size: 11px;
  padding: 0 5px 0 0;
  vertical-align: middle;
  opacity: 0.7;
  transition: opacity 0.15s;
  line-height: 1;
}

.bcp-cart-play-btn:hover {
  opacity: 1;
}

.bcp-discography-btn {
  display: block;
  margin-bottom: 10px;
  padding: 7px 14px;
  background: #1da0c3;
  color: #fff;
  border: none;
  border-radius: 4px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  opacity: 1;
  transition: opacity 0.15s;
}

.bcp-discography-btn:hover:not(:disabled) {
  opacity: 0.85;
}

.bcp-discography-btn:disabled {
  background: #333;
  color: #666;
  cursor: default;
}

/* The playlist status above the switch. */
#bcp-tabs {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  flex-shrink: 0;
  min-width: 180px;
  user-select: none;
}

/* One switch: the playlists sit on a grey track, the active one raised. */
.bcp-tab-list {
  display: flex;
  align-self: flex-start;
  align-items: center;
  gap: 2px;
  height: 20px;
  padding: 2px;
  border-radius: 5px;
  background: #ececec;
}

.bcp-tab {
  background: none;
  border: none;
  color: #777;
  cursor: pointer;
  padding: 0 10px;
  border-radius: 3px;
  font-size: 11px;
  line-height: 16px;
  font-family: inherit;
  white-space: nowrap;
  transition: color 0.15s, background 0.15s;
}

.bcp-tab:hover {
  color: #333;
}

.bcp-tab.bcp-tab-active {
  color: #1da0c3;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.bcp-tab.bcp-tab-unavailable {
  color: #bbb;
  cursor: help;
}

.bcp-tab.bcp-tab-unavailable.bcp-tab-error,
.bcp-tab.bcp-tab-unavailable.bcp-tab-warn {
  color: #c08050;
}

.bcp-grid-play-btn {
  background: none;
  border: none;
  cursor: pointer;
  color: #1da0c3;
  font-size: 11px;
  padding: 0 4px 0 0;
  vertical-align: middle;
  opacity: 0.7;
  transition: opacity 0.15s;
  line-height: 1;
}

.bcp-grid-play-btn:hover {
  opacity: 1;
}

.bcp-cart-play-btn.bcp-disabled,
.bcp-grid-play-btn.bcp-disabled {
  color: #888;
  opacity: 0.4;
  cursor: default;
}

/* Text links separated by dots, like "you own this · send as gift". */
.bcp-cart-actions {
  display: flex;
  align-items: center;
  height: 18px;
  overflow: hidden;
  font-size: 12px;
  white-space: nowrap;
}

.bcp-cart-actions > * + *::before {
  content: '·';
  display: inline-block;
  margin: 0 5px;
  color: #999;
}

.bcp-in-cart-badge {
  color: #333;
  font-size: 12px;
  white-space: nowrap;
  flex-shrink: 0;
}

.bcp-cart-action-btn {
  background: none;
  border: none;
  padding: 0;
  color: #1da0c3;
  cursor: pointer;
  font-family: inherit;
  font-size: 12px;
  white-space: nowrap;
}

.bcp-cart-action-btn:hover:not(:disabled) {
  text-decoration: underline;
}

.bcp-cart-action-btn:disabled,
.bcp-cart-action-btn.bcp-disabled,
.bcp-cart-action-btn.bcp-disabled:hover {
  color: #bbb;
  cursor: default;
  text-decoration: none;
}

.bcp-remove-btn {
  color: #c94c4c;
}

.bcp-queue-cart-marker {
  color: #1da0c3;
  font-size: 11px;
  flex-shrink: 0;
  margin-left: auto;
}

.bcp-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.bcp-tag-btn.bcp-tag-btn-active {
  color: #b8900a;
}

.bcp-queue-tag-btn {
  background: none;
  border: none;
  color: #bbb;
  cursor: pointer;
  flex-shrink: 0;
  font-size: 11px;
  padding: 0 2px;
  transition: color 0.15s;
}

.bcp-queue-tag-btn:hover {
  color: #777;
}

.bcp-queue-tag-btn.bcp-queue-tag-btn-active {
  color: #b8900a;
}

.bcp-queue-tag-btn.bcp-queue-tag-btn-active:hover {
  color: #8a6c08;
}

/* The player's own tooltip, quicker than the browser's (see setupTooltips). */
#bcp-wrapper > .bcp-tooltip {
  position: fixed;
  top: 0;
  left: 0;
  max-width: 320px;
  padding: 4px 8px;
  border-radius: 4px;
  background: #333;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  color: #fff;
  font-size: 11px;
  line-height: 1.35;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.1s, visibility 0.1s;
}

#bcp-wrapper > .bcp-tooltip.bcp-tooltip-visible {
  opacity: 1;
  visibility: visible;
}

.bcp-toast {
  background: #fff;
  border: 1px solid #ddd;
  border-radius: 8px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.18);
  color: #333;
  font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
  font-size: 15px;
  left: 50%;
  opacity: 0;
  padding: 16px 28px;
  pointer-events: none;
  position: fixed;
  top: 50%;
  transform: translateX(-50%) translateY(calc(-50% + 12px));
  transition: opacity 0.2s ease, transform 0.2s ease;
  white-space: nowrap;
  /* The top layer, like the player and the named-cart windows; added last, so
     it shows above an open window's backdrop. */
  z-index: 2147483647;
}

.bcp-toast-visible {
  opacity: 1;
  transform: translateX(-50%) translateY(-50%);
}

.bcp-toast-error {
  border-color: #efc4c4;
  color: #c94c4c;
}

.bcp-toast-warn {
  border-color: #ecd8b0;
  color: #b7791f;
}

.bcp-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  z-index: 2147483647;
  display: flex;
  align-items: center;
  justify-content: center;
}

.bcp-modal {
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
  max-width: 360px;
  padding: 20px 24px;
  width: 90%;
}

.bcp-modal-title {
  color: #1a1a1a;
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 8px;
}

.bcp-modal-body {
  color: #555;
  font-size: 13px;
  margin-bottom: 16px;
}

.bcp-modal-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.bcp-modal-btn {
  background: #fff;
  border: 1px solid #ccc;
  border-radius: 4px;
  color: #333;
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  padding: 7px 16px;
  transition: background 0.15s, border-color 0.15s;
}

.bcp-modal-btn:hover {
  background: #f5f5f5;
}

.bcp-modal-btn-destructive {
  background: #c94c4c;
  border-color: #c94c4c;
  color: #fff;
}

.bcp-modal-btn-destructive:hover {
  background: #b33f3f;
  border-color: #b33f3f;
}

a.itemName.bcp-playing {
  color: #1da0c3 !important;
  font-weight: 600;
}

.music-grid-item.bcp-playing p.title,
.collection-item-container.bcp-playing .collection-item-title {
  color: #1da0c3 !important;
  font-weight: 600;
}

/* The bottom player replaces Bandcamp's own one on collection pages. */
#collection-player.bcp-replaced {
  display: none !important;
}

/* Partial-checkout: checkboxes and button injected into Bandcamp's sidecart */

.bcp-cart-checkbox {
  accent-color: #1da0c3;
  cursor: pointer;
  height: 13px;
  margin: 0 4px 0 0;
  vertical-align: middle;
  width: 13px;
}

.bcp-checkout-selected-btn {
  display: block;
  margin: 6px 0 0;
  padding: 5px 10px;
  background: #1da0c3;
  color: #fff;
  border: none;
  border-radius: 4px;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: opacity 0.15s;
}

.bcp-checkout-selected-btn:hover:not(:disabled) {
  opacity: 0.85;
}

.bcp-checkout-selected-btn:disabled {
  background: #ccc;
  color: #666;
  cursor: default;
}

.bcp-checkout-selected-btn[hidden] {
  display: none;
}

/* Secondary to "Checkout selected" above it, so outlined rather than filled. */
.bcp-add-selected-button {
  display: block;
  margin: 4px 0 0;
  padding: 5px 10px;
  background: none;
  color: #1da0c3;
  border: 1px solid #1da0c3;
  border-radius: 4px;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: opacity 0.15s;
}

.bcp-add-selected-button:hover {
  opacity: 0.85;
}

.bcp-add-selected-button[hidden] {
  display: none;
}

/* Dark mode, switched on in the extension options. It covers the player and its
   toasts only: modals and the controls injected into Bandcamp's page stay light. */

#bcp-wrapper.bcp-dark {
  color: #e6e6e6;
  /* Dark scrollbar for the queue. */
  color-scheme: dark;
}

#bcp-wrapper.bcp-dark #bcp-collapse-btn,
#bcp-wrapper.bcp-dark #bcp-queue,
#bcp-wrapper.bcp-dark #bcp-tempo-panel,
#bcp-wrapper.bcp-dark #bcp-bar {
  background: #1f1f1f;
  border-color: #3a3a3a;
}

#bcp-wrapper.bcp-dark #bcp-collapse-btn {
  color: #a0a0a0;
}

#bcp-wrapper.bcp-dark #bcp-collapse-btn:hover,
#bcp-wrapper.bcp-dark .bcp-btn:hover:not(:disabled),
#bcp-wrapper.bcp-dark .bcp-tab:hover {
  color: #fff;
}

#bcp-wrapper.bcp-dark .bcp-queue-item {
  border-bottom-color: #2c2c2c;
}

#bcp-wrapper.bcp-dark .bcp-queue-item:hover {
  background: #2a2a2a;
}

#bcp-wrapper.bcp-dark .bcp-queue-item.bcp-active {
  background: #17323b;
}

#bcp-wrapper.bcp-dark .bcp-queue-title,
#bcp-wrapper.bcp-dark .bcp-release-title,
#bcp-wrapper.bcp-dark .bcp-track-artist,
#bcp-wrapper.bcp-dark .bcp-track-title,
#bcp-wrapper.bcp-dark .bcp-time,
#bcp-wrapper.bcp-dark .bcp-in-cart-badge {
  color: #e6e6e6;
}

#bcp-wrapper.bcp-dark .bcp-btn,
#bcp-wrapper.bcp-dark .bcp-tempo-label,
#bcp-wrapper.bcp-dark .bcp-tab {
  color: #a0a0a0;
}

#bcp-wrapper.bcp-dark .bcp-queue-num,
#bcp-wrapper.bcp-dark .bcp-queue-sub,
#bcp-wrapper.bcp-dark .bcp-status,
#bcp-wrapper.bcp-dark .bcp-cart-actions > * + *::before {
  color: #8a8a8a;
}

#bcp-wrapper.bcp-dark .bcp-btn:disabled,
#bcp-wrapper.bcp-dark .bcp-cart-action-btn:disabled,
#bcp-wrapper.bcp-dark .bcp-cart-action-btn.bcp-disabled,
#bcp-wrapper.bcp-dark .bcp-queue-tag-btn {
  color: #555;
}

#bcp-wrapper.bcp-dark .bcp-queue-tag-btn:hover {
  color: #a0a0a0;
}

#bcp-wrapper.bcp-dark .bcp-bpm-btn,
#bcp-wrapper.bcp-dark .bcp-tempo-panel-btn,
#bcp-wrapper.bcp-dark .bcp-bpm-input {
  border-color: #444;
}

#bcp-wrapper.bcp-dark .bcp-bpm-btn.bcp-bpm-kept {
  border-color: #1da0c3;
}

#bcp-wrapper.bcp-dark .bcp-bpm-input {
  background: #2a2a2a;
}

#bcp-wrapper.bcp-dark .bcp-bpm-input:disabled {
  background: #2a2a2a;
  color: #a0a0a0;
}

#bcp-wrapper.bcp-dark .bcp-tap-btn:active {
  background: #17323b;
}

#bcp-wrapper.bcp-dark #bcp-artwork {
  background: #333;
}

#bcp-wrapper.bcp-dark .bcp-btn.bcp-toggle-on,
#bcp-wrapper.bcp-dark .bcp-btn.bcp-toggle-on:hover:not(:disabled) {
  color: #1da0c3;
}

#bcp-wrapper.bcp-dark .bcp-btn.bcp-control-unavailable,
#bcp-wrapper.bcp-dark .bcp-btn.bcp-control-unavailable:hover {
  color: #555;
}

#bcp-wrapper.bcp-dark .bcp-btn-play {
  color: #1f1f1f;
  background: #e6e6e6;
}

#bcp-wrapper.bcp-dark .bcp-btn-play:hover:not(:disabled) {
  color: #000;
  background: #fff;
}

#bcp-wrapper.bcp-dark .bcp-btn-play:disabled {
  color: #1f1f1f;
  background: #4a4a4a;
}

#bcp-wrapper.bcp-dark .bcp-spinner {
  border-color: rgba(255, 255, 255, 0.2);
  border-top-color: #ddd;
}

#bcp-wrapper.bcp-dark input[type=range].bcp-range {
  background-image: linear-gradient(to right, #888 var(--bcp-fill, 0%), #3d3d3d var(--bcp-fill, 0%));
}

#bcp-wrapper.bcp-dark input[type=range].bcp-range::-webkit-slider-thumb {
  background: #ccc;
}

#bcp-wrapper.bcp-dark input[type=range].bcp-seek {
  background: linear-gradient(to right, #999 var(--bcp-fill, 0%), #3a3a3a var(--bcp-fill, 0%));
}

#bcp-wrapper.bcp-dark .bcp-waveform {
  --bcp-waveform-hover: #2f6e80;
  --bcp-waveform-future: #4a4a4a;
}

#bcp-wrapper.bcp-dark input[type=range].bcp-seek::-webkit-slider-thumb {
  background: #ddd;
}

#bcp-wrapper.bcp-dark .bcp-tab-list {
  background: #2e2e2e;
}

#bcp-wrapper.bcp-dark .bcp-tab.bcp-tab-active {
  color: #1da0c3;
  background: #474747;
  box-shadow: none;
}

#bcp-wrapper.bcp-dark .bcp-tab.bcp-tab-unavailable {
  color: #666;
}

#bcp-wrapper.bcp-dark .bcp-tab.bcp-tab-unavailable.bcp-tab-error,
#bcp-wrapper.bcp-dark .bcp-tab.bcp-tab-unavailable.bcp-tab-warn {
  color: #d79a6a;
}

/* The light reds and yellows are too dark to read on the dark background. */
#bcp-wrapper.bcp-dark .bcp-no-stream,
#bcp-wrapper.bcp-dark .bcp-remove-btn,
#bcp-wrapper.bcp-dark .bcp-status-error {
  color: #e06c6c;
}

#bcp-wrapper.bcp-dark .bcp-status-warn {
  color: #d9a441;
}

#bcp-wrapper.bcp-dark .bcp-tag-btn.bcp-tag-btn-active,
#bcp-wrapper.bcp-dark .bcp-queue-tag-btn.bcp-queue-tag-btn-active {
  color: #d4ae2a;
}

#bcp-wrapper.bcp-dark .bcp-queue-tag-btn.bcp-queue-tag-btn-active:hover {
  color: #f0c94a;
}

#bcp-wrapper.bcp-dark .bcp-status-loading {
  color: #1da0c3;
}

#bcp-wrapper.bcp-dark > .bcp-tooltip {
  background: #e6e6e6;
  color: #1f1f1f;
}

.bcp-toast.bcp-dark {
  background: #262626;
  border-color: #444;
  color: #e6e6e6;
}

.bcp-toast.bcp-dark.bcp-toast-error {
  border-color: #6b3535;
  color: #e06c6c;
}

.bcp-toast.bcp-dark.bcp-toast-warn {
  border-color: #6b5430;
  color: #d9a441;
}

@media (max-width: 1440px) {
  .bcp-track-info {
    width: 200px;
  }
}

@media (max-width: 1200px) {
  #bcp-bar {
    flex-wrap: wrap;
    row-gap: 8px;
  }

  .bcp-track-info {
    flex: 1 1 120px;
    width: auto;
  }

  .bcp-center {
    order: 100;
    flex-basis: 100%;
  }

  /* On its own row the title already starts level with the play button. */
  .bcp-progress {
    padding-top: 0;
  }

  /* The seek bar is on the row below, so the usual gap is enough. */
  .bcp-side {
    margin-left: 0;
  }
}

@media (max-width: 900px) {
  .bcp-tempo-label,
  .bcp-tempo-reset-btn,
  .bcp-tempo-range-btn {
    display: none;
  }
}

@media (max-width: 720px) {
  .bcp-status {
    display: none;
  }

  /* Keep the switch on the bottom line without the status above it. */
  #bcp-tabs {
    justify-content: flex-end;
  }
}

@media (max-width: 520px) {
  .bcp-tempo-area {
    display: none;
  }
}
`;

// Backdrop/card shell shared by the cart history, remove-purchased and
// named-cart modals, plus the named-cart modal's own rules
// and the sidecart's "Checkout a cart", "Cart history" and "Remove purchased
// items from cart" buttons, which show without a player.
export const MODAL_CSS = `
  .bcp-hb{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2147483647;display:flex;align-items:center;justify-content:center}
  .bcp-hm{background:#fff;color:#1a1a1a;border-radius:8px;padding:20px 24px;max-width:520px;width:90%;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 8px 32px rgba(0,0,0,.3);font-family:inherit;font-size:14px}
  .bcp-hm h3{margin:0 0 14px;font-size:15px;font-weight:600}
  .bcp-hl{list-style:none;margin:0 0 16px;padding:0;overflow-y:auto;flex:1 1 auto}
  .bcp-hl li{padding:9px 8px;border-radius:4px;border-bottom:1px solid #f0f0f0}
  .bcp-hl li:last-child{border-bottom:none}
  .bcp-hl li.bcp-clickable{cursor:pointer}
  .bcp-hl li.bcp-clickable:hover{background:#f0f9fc}
  .bcp-ha{display:flex;justify-content:flex-end;flex-shrink:0}
  .bcp-ha button{padding:7px 16px;border-radius:4px;border:1px solid #ccc;cursor:pointer;font-size:13px;font-family:inherit}
  .bcp-hcl:hover{background:#f5f5f5}
  .bcp-nc-row{display:flex;align-items:center;gap:8px}
  .bcp-nc-row input[type=checkbox]{accent-color:#1da0c3;cursor:pointer}
  .bcp-nc-name{flex:1;font-size:13px}
  .bcp-nc-meta{color:#999;font-size:12px;white-space:nowrap}
  .bcp-nc-meta.bcp-nc-stale{color:#c98a00}
  .bcp-nc-items{list-style:none;margin:5px 0 0;padding:0 0 0 8px;font-size:12px}
  .bcp-nc-items li{padding:1px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px}
  .bcp-nc-new{display:flex;gap:6px;margin-top:4px;padding:8px;border-top:1px solid #f0f0f0}
  .bcp-nc-new input[type=text]{flex:1;padding:5px 8px;border:1px solid #ccc;border-radius:4px;font-size:13px;font-family:inherit}
  .bcp-nc-new button{padding:5px 12px;border-radius:4px;border:1px solid #1da0c3;color:#1da0c3;background:none;cursor:pointer;font-size:12px;font-family:inherit}
  .bcp-nc-empty{color:#999;font-style:italic;padding:8px 0}
  .bcp-nc-checkout-btn{padding:4px 10px;border-radius:3px;border:1px solid #1da0c3;color:#1da0c3;background:none;cursor:pointer;font-size:12px;font-family:inherit;white-space:nowrap}
  .bcp-nc-checkout-btn:disabled{border-color:#ccc;color:#999;cursor:default}
  .bcp-nc-delete-btn{padding:4px 8px;border-radius:3px;border:1px solid #c0392b;color:#c0392b;background:none;cursor:pointer;font-size:11px;font-family:inherit;white-space:nowrap}
  .bcp-checkout-cart-btn,
  .bcp-restore-btn,
  .bcp-remove-owned-btn {
    display: block;
    margin: 4px 0 0;
    padding: 5px 10px;
    background: none;
    color: #1da0c3;
    border: 1px solid #1da0c3;
    border-radius: 4px;
    font-size: 12px;
    font-family: inherit;
    cursor: pointer;
    transition: opacity 0.15s;
  }

  .bcp-checkout-cart-btn:hover:not(:disabled),
  .bcp-restore-btn:hover:not(:disabled),
  .bcp-remove-owned-btn:hover:not(:disabled) {
    opacity: 0.85;
  }

  .bcp-checkout-cart-btn:disabled,
  .bcp-remove-owned-btn:disabled {
    border-color: #ccc;
    color: #999;
    cursor: default;
  }

  .bcp-checkout-cart-btn[hidden],
  .bcp-remove-owned-btn[hidden] {
    display: none;
  }
`;

export function ensureModalStyles(): void {
  if (document.getElementById('bcp-modal-styles')) return;
  const style = document.createElement('style');
  style.id = 'bcp-modal-styles';
  style.textContent = MODAL_CSS;
  document.head.appendChild(style);
}
