import type { NamedCart, PlaylistId, PlaylistTrack } from './types';
import { namedCartMembership } from './named-carts';
import { PLAYER_CSS } from './styles';
import { normalizeUrl } from './url';
import { isStreamFresh } from './cache';
import { log } from './log';
import type { TempoAnalyzer, TrackTempo } from './tempo-analyzer';
import type { WaveformLoader } from './waveform-loader';
import { waveformBars } from './waveform';
import {
  LOW_CONFIDENCE,
  addTap,
  effectiveBpm,
  formatBpm,
  rateForTargetBpm,
  rateToMatchBpm,
  tappedBpm,
} from './tempo-analysis';

// 'album' adds the album a single-track page belongs to (track.albumUrl).
type CartAddType = 'track' | 'release' | 'album';

const TEMPO_RANGES = [
  { label: '±6',   min: 0.94, max: 1.06 },
  { label: '±10',  min: 0.90, max: 1.10 },
  { label: '±16',  min: 0.84, max: 1.16 },
  { label: 'WIDE', min: 0.10, max: 2.00 },
] as const;

type StatusKind = 'loading' | 'error' | 'warn' | 'info';

// Tab labels for playlists that are first made by adding tracks to them.
export const PLAYLIST_LABELS: Record<PlaylistId, string> = {
  currentpage: 'Current page',
  cart: 'Cart',
  discography: 'Label discography',
  collection: 'Collection',
  wishlist: 'Wishlist',
  feed: 'Feed',
  newreleases: 'New releases',
};

// How many upcoming tracks get a fresh stream link and start buffering while
// the current one plays.
const PRELOAD_AHEAD = 4;
// How many upcoming tracks get their waveform loaded before they play, while
// "Show a waveform" is on. Each is a whole-track download, so fewer than
// PRELOAD_AHEAD.
const WAVEFORM_PREFETCH_AHEAD = 2;
// How long preloading leaves a track alone after its refresh failed.
const PRELOAD_RETRY_AFTER_MS = 10 * 60 * 1000;

interface PlaylistState {
  label: string;
  tracks: PlaylistTrack[];
  lastIndex: number;
  statusMsg: string;
  statusKind: StatusKind;
  // Plays the releases last to first; tracks within a release keep their order.
  reversed: boolean;
  // Whether anything in the playlist was played; until then it sits on its
  // first track in play order, which moves when the order is reversed.
  started: boolean;
  // The playing track was removed and lastIndex already points at the track
  // that plays after it, so next() plays lastIndex itself.
  nextIsCurrent: boolean;
}

export class Player {
  readonly wrapper: HTMLElement;
  private bar: HTMLElement;
  private queueEl: HTMLElement;

  private audio: HTMLAudioElement;
  private playlists = new Map<PlaylistId, PlaylistState>();
  private activeId: PlaylistId | null = null;

  private artworkEl!: HTMLImageElement;
  private titleEl!: HTMLAnchorElement;
  private releaseEl!: HTMLAnchorElement;
  private artistEl!: HTMLElement;
  private playPauseBtn!: HTMLButtonElement;
  private prevBtn!: HTMLButtonElement;
  private nextBtn!: HTMLButtonElement;
  private seekBar!: HTMLInputElement;
  private progressEl!: HTMLElement;
  // Drawn in place of the seek bar while "Show a waveform" is on and the
  // track's waveform has loaded. Null hides it.
  private waveformLoader: WaveformLoader | null = null;
  private waveformCanvas!: HTMLCanvasElement;
  private waveformLoadingEl!: HTMLElement;
  // Where the waveform shows the track to be: how far it has played, or where
  // it is being dragged to. From 0 to 1.
  private waveformProgress = 0;
  // Where the pointer is over the waveform, from 0 to 1, or null.
  private waveformHover: number | null = null;
  private waveformRenderScheduled = false;
  private cachedWaveformColors: { playedColor: string; hoverColor: string; futureColor: string } | null = null;
  private currentTimeEl!: HTMLElement;
  private totalTimeEl!: HTMLElement;
  private tempoSlider!: HTMLInputElement;
  private tempoResetBtn!: HTMLButtonElement;
  private tempoRangeBtn!: HTMLButtonElement;
  private tempoMTBtn!: HTMLButtonElement;
  // Detects and remembers track BPMs. Null hides the BPM controls.
  private tempoAnalyzer: TempoAnalyzer | null = null;
  private bpmBtn!: HTMLButtonElement;
  private tempoPanel!: HTMLElement;
  private tempoPanelVisible = false;
  private tempoPanelTrackEl!: HTMLElement;
  private trackBpmInput!: HTMLInputElement;
  private halveBpmBtn!: HTMLButtonElement;
  private doubleBpmBtn!: HTMLButtonElement;
  private detectBpmBtn!: HTMLButtonElement;
  private tempoNoteEl!: HTMLElement;
  private playingBpmInput!: HTMLInputElement;
  private playingPercentEl!: HTMLElement;
  private tapBtn!: HTMLButtonElement;
  private tapReadoutEl!: HTMLElement;
  private tapSaveBtn!: HTMLButtonElement;
  private keepBpmBtn!: HTMLButtonElement;
  private keepBpmNoteEl!: HTMLElement;
  // Whether the BPM controls show: only while "Detect track BPMs" is on.
  private tempoShown = false;
  // Taps of the tap tempo button in the current run, in milliseconds.
  private tapTimes: number[] = [];
  private tapTrack: PlaylistTrack | null = null;
  // While set, every track plays at this BPM: the tempo slider moves to match
  // each one as it loads (see applyKeepBpm).
  private keptBpm: number | null = null;
  // The track keptBpm was last applied to, so it is applied once per track and
  // moving the slider afterwards isn't undone.
  private keptBpmAppliedTo: PlaylistTrack | null = null;
  // BPM labels in the queue, updated in place as BPMs are found.
  private queueBpmEls = new Map<PlaylistTrack, HTMLElement>();
  private tempoRenderScheduled = false;
  private playbackRate = 1;
  private preservesPitch = true;
  private tempoRangeIndex = 1;
  private showDiscographyButton = true;
  // Saved reverse-order choice per playlist, applied when a playlist is set.
  private reversedPlaylists: Partial<Record<PlaylistId, boolean>> = {};
  private statusEl!: HTMLElement;
  private queueToggleBtn!: HTMLButtonElement;

  private queueVisible = false;
  private playerVisible = true;
  // Playlists that can't be played (yet), shown as greyed-out tabs that explain
  // why, or as clickable tabs when they load on demand.
  private unavailablePlaylists = new Map<PlaylistId, { label: string; reason: string; kind: StatusKind; onLoad?: () => void }>();
  private collapseBtn!: HTMLButtonElement;
  private seeking = false;
  // Bumped by every play, pause and track change, so a play that is still
  // waiting for a fresh stream link can tell it has been superseded.
  private playRequestId = 0;
  private playPending = false;
  private playStarts = 0;
  // The track whose stream is in the audio element. It can differ from the
  // current track, e.g. after the playing release is removed from the cart.
  private sourceTrack: PlaylistTrack | null = null;
  private streamRetriedFor: PlaylistTrack | null = null;
  // Upcoming tracks buffering in standby audio elements, keyed by stream link,
  // so skipping ahead swaps one in instead of starting a cold load.
  private preloaded = new Map<string, HTMLAudioElement>();
  // Bumped by every preload run and playlist switch, so an older run stops
  // once superseded.
  private preloadRunId = 0;
  // Tracks whose preload refresh still left a stale link (e.g. the release page
  // is gone), mapped to when preloading may try again. Retrying on every
  // 'playing' event would hammer Bandcamp; playing the track still refreshes it.
  private preloadRetryAt = new WeakMap<PlaylistTrack, number>();

  private announcer!: HTMLElement;
  private cartUrls = new Set<string>();
  // Called after what's in the cart changed, for views outside the player.
  private cartChangeListeners: (() => void)[] = [];
  private cartActionsEl!: HTMLElement;
  private playlistTabsEl!: HTMLElement;
  private reverseSlot!: HTMLElement;

  private namedCarts: NamedCart[] = [];
  private namedCartMembership = new Map<string, string[]>();
  // Opens the named-cart picker for a cart item. Null while named carts are off
  // (the option, or incognito), which hides their controls. See setOnTagTrack.
  private onTagTrack: ((track: PlaylistTrack, cartItemUrl: string) => void) | null = null;

  onCartAdd?: (track: PlaylistTrack, addType: CartAddType) => Promise<boolean | void>;
  onCartRemove?: (track: PlaylistTrack, cartItemUrl: string) => Promise<void>;
  // Set on the fan's own wishlist page: takes the wishlist item the track
  // belongs to off the wishlist. Offered for tracks played from the Wishlist.
  // Resolves to whether it was removed.
  onWishlistRemove?: (track: PlaylistTrack) => Promise<boolean>;
  onCheckoutSelected?: (selectedRawUrls: string[]) => Promise<void>;
  onPlaybackStart?: () => void;
  onPlayStateChange?: (playing: boolean) => void;
  onCurrentPageTrackChange?: (pageUrl: string) => void;
  onTrackChange?: (id: PlaylistId, index: number) => void;
  onSeek?: (fraction: number) => void;
  onDiscographyButtonVisibilityChange?: (show: boolean) => void;
  // Updates the track's streamUrl in place; `force` skips any cached copy and
  // `bulk` queues the fetch behind ones the user is waiting on.
  onRefreshStream?: (track: PlaylistTrack, force: boolean, bulk?: boolean) => Promise<void>;

  constructor(initialPlaylist: PlaylistTrack[]) {
    this.audio = this.createAudio();
    this.audio.preservesPitch = this.preservesPitch;

    injectStyles();

    this.wrapper = document.createElement('div');
    this.wrapper.id = 'bcp-wrapper';

    this.collapseBtn = btn('Hide player ▼', '');
    this.collapseBtn.id = 'bcp-collapse-btn';
    this.collapseBtn.addEventListener('click', () => this.togglePlayer());

    this.queueEl = this.buildQueueEl();
    this.tempoPanel = this.buildTempoPanel();
    this.bar = this.buildBarEl();

    this.wrapper.appendChild(this.collapseBtn);
    this.wrapper.appendChild(this.queueEl);
    this.wrapper.appendChild(this.tempoPanel);
    this.wrapper.appendChild(this.bar);

    this.announcer = el('div', 'bcp-visually-hidden');
    this.announcer.setAttribute('role', 'status');
    this.wrapper.appendChild(this.announcer);

    const syncPageOffsets = () => {
      document.body.style.paddingBottom = this.wrapper.offsetHeight + 'px';
      // The collapse tab sticks out above the wrapper, so floating buttons
      // from other extensions (Batchcamp's download button) must clear it too.
      const coveredHeight = this.wrapper.offsetHeight + this.collapseBtn.offsetHeight;
      document.documentElement.style.setProperty('--bcp-covered-height', coveredHeight + 'px');
    };
    const resizeObserver = new ResizeObserver(syncPageOffsets);
    resizeObserver.observe(this.wrapper);
    resizeObserver.observe(this.collapseBtn);

    this.setupMediaSession();
    this.setupTooltips();

    chrome.storage.local.get(['tempoRangeIndex', 'preservesPitch', 'showDiscographyButton', 'reversedPlaylists'], (result) => {
      if (typeof result['tempoRangeIndex'] === 'number') {
        this.tempoRangeIndex = result['tempoRangeIndex'] as number;
      }
      if (typeof result['preservesPitch'] === 'boolean') {
        this.preservesPitch = result['preservesPitch'] as boolean;
        this.audio.preservesPitch = this.preservesPitch;
      }
      if (typeof result['showDiscographyButton'] === 'boolean') {
        this.showDiscographyButton = result['showDiscographyButton'] as boolean;
      }
      const reversed = result['reversedPlaylists'];
      if (reversed && typeof reversed === 'object') {
        this.reversedPlaylists = reversed as Partial<Record<PlaylistId, boolean>>;
        for (const [id, state] of this.playlists) {
          this.applyReversed(id, state, !!this.reversedPlaylists[id]);
        }
        this.updatePlaylistTabs();
        this.updateQueueEl();
        this.updateNavButtons();
      }
      this.updateTempoUI();
      if (!this.showDiscographyButton) {
        this.onDiscographyButtonVisibilityChange?.(false);
      }
    });

    if (initialPlaylist.length > 0) {
      this.setPlaylist('cart', 'Cart', initialPlaylist);
    } else {
      this.updatePlaylistTabs();
    }
  }

  // --- Public API -----------------------------------------------------------

  get discographyButtonEnabled(): boolean {
    return this.showDiscographyButton;
  }

  setDarkMode(enabled: boolean) {
    this.wrapper.classList.toggle('bcp-dark', enabled);
    this.cachedWaveformColors = null;
    if (this.waveformCanvas && !this.waveformCanvas.hidden) this.drawWaveform();
    for (const toast of document.querySelectorAll('.bcp-toast')) toast.classList.toggle('bcp-dark', enabled);
  }

  // Shows a greyed-out tab for a playlist that is loading, failed to load or
  // is empty; hovering or clicking it shows `reason`. Setting or adding tracks
  // to the playlist replaces it with the normal tab.
  setPlaylistUnavailable(id: PlaylistId, label: string, reason: string, kind: StatusKind = 'info') {
    this.unavailablePlaylists.set(id, { label, reason, kind });
    this.updatePlaylistTabs();
  }

  // Shows a clickable tab for a playlist that only loads when asked; `onLoad`
  // runs on click and is expected to set or grey out the playlist.
  setPlaylistOnDemand(id: PlaylistId, label: string, hint: string, onLoad: () => void) {
    this.unavailablePlaylists.set(id, { label, reason: hint, kind: 'info', onLoad });
    this.updatePlaylistTabs();
  }

  // Shows the BPM of tracks next to the tempo controls and in the queue, and
  // detects them as they play while the analyzer is enabled.
  setTempoAnalyzer(analyzer: TempoAnalyzer) {
    this.tempoAnalyzer = analyzer;
    analyzer.onChange(() => this.scheduleTempoRender());
    for (const state of this.playlists.values()) void analyzer.load(state.tracks);
    this.syncTempoVisibility();
  }

  // Draws a waveform of the track in place of the seek bar while the loader
  // is enabled, loading it once the track plays.
  setWaveformLoader(loader: WaveformLoader) {
    this.waveformLoader = loader;
    loader.onChange(() => this.scheduleWaveformRender());
    loader.setPlaybackCheck(() => !this.audio.paused);
    const track = this.currentTrack();
    if (track) void loader.loadStored(track);
    this.renderWaveform();
  }

  setPlaylist(id: PlaylistId, label: string, tracks: PlaylistTrack[]) {
    void this.tempoAnalyzer?.load(tracks);
    const previous = this.playlists.get(id);
    // A reloaded playlist that has played keeps its cued or playing track, so
    // next() carries on from it, and still counts as played. Otherwise cue the
    // first track that can stream, so the play button works right away.
    const current = previous?.tracks[previous.lastIndex];
    const foundIndex = current
      ? tracks.findIndex((t) => normalizeUrl(t.pageUrl) === normalizeUrl(current.pageUrl))
      : -1;
    const keptIndex = foundIndex !== -1 && (previous!.started || !tracks[foundIndex]!.unplayable) ? foundIndex : -1;
    const state: PlaylistState = {
      label, tracks, lastIndex: 0, statusMsg: '', statusKind: 'info',
      reversed: !!this.reversedPlaylists[id], started: previous?.started ?? false,
      nextIsCurrent: keptIndex !== -1 && previous!.nextIsCurrent,
    };
    state.lastIndex = keptIndex !== -1 ? keptIndex : firstPlayable(state);
    // A dropped track still playing hands over to the cued one when it ends.
    if (keptIndex === -1 && this.activeId === id && !this.audio.paused) state.nextIsCurrent = true;
    this.playlists.set(id, state);
    if (tracks.length > 0) this.unavailablePlaylists.delete(id);
    this.updatePlaylistTabs();
    if (!previous && this.playlists.size === 1) {
      this.selectPlaylist(id);
    } else if (this.activeId === id) {
      // Leave a track that is still playing alone; it was dropped from the list.
      if (keptIndex === -1 && this.audio.paused) this.loadTrack(state.lastIndex, true);
      else {
        this.updateQueueEl();
        this.updateNavButtons();
      }
    }
  }

  selectPlaylist(id: PlaylistId, silent = false) {
    const state = this.playlists.get(id);
    if (!state) return;
    this.audio.pause();
    // loadTrack() calls audio.load() when the stream URL changes, which removes
    // pending tasks from the media element's event queue — including the 'pause'
    // event dispatched above. Reflect the paused state explicitly so the glyph
    // and onPlayStateChange callbacks aren't silently dropped.
    // Skip when silent: silent selects are native-driven (onNativePlay → jumpTo)
    // and play right away, so there is no paused state to show.
    if (!silent) {
      this.reflectPlaybackState(false);
      // Reset playback position to the beginning. audio.load() does this when the
      // stream URL changes, but not when the same track is reloaded — explicit
      // reset covers both cases.
      this.audio.currentTime = 0;
      this.currentTimeEl.textContent = fmtTime(0);
      this.setSeekPercent(0);
    }
    if (this.activeId !== id) this.clearPreloaded();
    this.activeId = id;
    this.updatePlaylistTabs();
    this.updateQueueEl();
    // Always load silently: tab switches must not fire onCurrentPageTrackChange,
    // which clicks the native row and triggers a native 'play' event that echoes
    // back through onNativePlay and restarts the bottom player. jumpTo() calls
    // loadTrack() separately with the correct silent value when it needs to play.
    this.loadTrack(state.lastIndex, true);
    this.setStatus(state.statusMsg, state.statusKind);
  }

  jumpTo(id: PlaylistId, index: number, silent = false) {
    if (this.activeId !== id) {
      this.selectPlaylist(id, silent);
    }
    this.loadTrack(index, silent);
    void this.startPlayback({});
  }

  showToast(msg: string, kind: StatusKind = 'info') {
    const toast = el('div', `bcp-toast bcp-toast-${kind}`);
    // Toasts sit outside the wrapper, so they carry its dark mode class themselves.
    toast.classList.toggle('bcp-dark', this.wrapper.classList.contains('bcp-dark'));
    toast.setAttribute('aria-hidden', 'true');
    toast.textContent = msg;
    // Screen readers announce changes to an existing live region, not a newly
    // added element, so the message also goes to the player's persistent one.
    this.announcer.textContent = '';
    setTimeout(() => { this.announcer.textContent = msg; }, 50);
    document.body.appendChild(toast);
    // Force reflow so the CSS transition has a starting state to animate from.
    toast.getBoundingClientRect();
    toast.classList.add('bcp-toast-visible');
    setTimeout(() => {
      toast.classList.remove('bcp-toast-visible');
      toast.addEventListener('transitionend', () => toast.remove(), { once: true });
    }, 3000);
  }

  setStatus(msg: string, kind: StatusKind = 'info') {
    this.statusEl.textContent = msg;
    // The status line is cut short to fit above the playlist switch. Only the
    // tooltip: screen readers already read its text.
    this.statusEl.dataset.tooltip = msg;
    this.statusEl.className = `bcp-status bcp-status-${kind}`;
    const state = this.active();
    if (state) {
      state.statusMsg = msg;
      state.statusKind = kind;
    }
  }

  setPlaylistStatus(id: PlaylistId, msg: string, kind: StatusKind = 'info') {
    const state = this.playlists.get(id);
    if (!state) return;
    state.statusMsg = msg;
    state.statusKind = kind;
    if (id === this.activeId) {
      this.setStatus(msg, kind);
    }
  }

  setCartUrls(urls: Set<string>) {
    this.cartUrls = urls;
    this.updateCartViews();
    for (const listener of this.cartChangeListeners) listener();
  }

  addCartChangeListener(listener: () => void) {
    this.cartChangeListeners.push(listener);
  }

  removeCartUrl(url: string) {
    const normalized = normalizeUrl(url);
    if (!this.cartUrls.has(normalized)) return;
    const updated = new Set(this.cartUrls);
    updated.delete(normalized);
    this.setCartUrls(updated);
  }

  setNamedCarts(carts: NamedCart[]) {
    this.namedCarts = carts;
    this.namedCartMembership = namedCartMembership(carts);
    this.updateCartViews();
  }

  // Turns named carts on with the handler that opens their picker, or off with
  // null, and redraws the controls that depend on it.
  setOnTagTrack(handler: ((track: PlaylistTrack, cartItemUrl: string) => void) | null) {
    this.onTagTrack = handler;
    this.updateCartViews();
  }

  // Redraws what shows a track's cart state: the queue rows and the bar's links.
  updateCartViews() {
    this.updateQueueEl();
    const state = this.active();
    const track = state?.tracks[state.lastIndex];
    if (track) this.updateCartActions(track);
  }

  addCartUrl(url: string) {
    const normalized = normalizeUrl(url);
    if (this.cartUrls.has(normalized)) return;
    const updated = new Set(this.cartUrls);
    updated.add(normalized);
    this.setCartUrls(updated);
  }

  // Returns the starting index of the newly added tracks, or null if nothing was added.
  addTracksToPlaylist(id: PlaylistId, tracks: PlaylistTrack[]): number | null {
    let state = this.playlists.get(id);
    if (!state) {
      // Initialise the playlist on first add (e.g. cart was empty at page load).
      if (tracks.length === 0) return null;
      this.setPlaylist(id, PLAYLIST_LABELS[id], []);
      state = this.playlists.get(id)!;
    }
    const existingPages = new Set(state.tracks.map((t) => t.pageUrl));
    const toAdd = tracks.filter((t) => !existingPages.has(t.pageUrl));
    if (toAdd.length === 0) return null;
    void this.tempoAnalyzer?.load(toAdd);
    const startIndex = state.tracks.length;
    state.tracks.push(...toAdd);
    this.unavailablePlaylists.delete(id);
    // The reverse button depends on how many releases there are.
    this.updatePlaylistTabs();
    if (this.activeId === id) {
      // Selecting an empty playlist leaves the bar blank, so load its first
      // track now, unless a removed track is still playing.
      if (startIndex === 0 && this.audio.paused) this.loadTrack(firstPlayable(state), true);
      else {
        this.updateQueueEl();
        // The playing track may have been the last one, with nothing to skip to.
        this.updateNavButtons();
      }
    }
    return startIndex;
  }

  // The track a playlist starts from: its first playable one in play order.
  firstTrackIndex(id: PlaylistId): number | undefined {
    const state = this.playlists.get(id);
    return state && state.tracks.length > 0 ? firstPlayable(state) : undefined;
  }

  getPlaylistTracks(id: PlaylistId): PlaylistTrack[] {
    return this.playlists.get(id)?.tracks ?? [];
  }

  pause() {
    const wasPending = this.playPending;
    this.cancelPendingPlay();
    this.audio.pause();
    // A play still waiting for its stream link has no audio to fire 'pause'.
    if (wasPending && this.audio.paused) this.reflectPlaybackState(false);
  }

  play() {
    void this.startPlayback({ track: this.sourceTrack ?? undefined });
  }

  getActiveTrack(id: PlaylistId): PlaylistTrack | null {
    const state = this.playlists.get(id);
    if (!state) return null;
    return state.tracks[state.lastIndex] ?? null;
  }

  seekToFraction(fraction: number) {
    if (!isFinite(this.audio.duration)) return;
    this.audio.currentTime = fraction * this.audio.duration;
    this.setSeekPercent(fraction * 100);
  }

  // Makes the track at `pageUrl` the current one without changing whether the
  // player is playing: a playing player plays it, a paused one waits on it.
  cueTrackByPageUrl(id: PlaylistId, pageUrl: string) {
    const state = this.playlists.get(id);
    if (!state) return;
    const idx = state.tracks.findIndex((t) => normalizeUrl(t.pageUrl) === normalizeUrl(pageUrl));
    if (idx === -1) return;
    if (id !== this.activeId) {
      state.lastIndex = idx;
      return;
    }
    // Reloading the current track would cancel a play waiting for its link.
    if (idx === state.lastIndex) return;
    const wasPlaying = this.isPlayingOrPending;
    this.loadTrack(idx, true);
    // Swapping the source stops the old audio without a 'pause' event, so
    // keep playing rather than go silent behind a pause button.
    if (wasPlaying) void this.startPlayback({});
  }

  /** Stop audio, remove injected UI, and reset the body padding. */
  destroy() {
    this.audio.pause();
    this.audio.src = '';
    this.clearPreloaded();
    this.wrapper.remove();
    document.body.style.paddingBottom = '';
    document.documentElement.style.removeProperty('--bcp-covered-height');
  }

  removeTracksByReleaseUrl(id: PlaylistId, releaseUrl: string) {
    const normalized = normalizeUrl(releaseUrl);
    this.removeTracks(id, (t) => normalizeUrl(t.releaseUrl) === normalized);
  }

  removeTracks(id: PlaylistId, shouldRemove: (track: PlaylistTrack) => boolean) {
    const state = this.playlists.get(id);
    if (!state) return;
    this.removeFromState(state, shouldRemove);
    if (this.activeId === id) {
      // Don't touch the audio — let the current stream finish naturally.
      this.updatePlaylistTabs();
      this.updateQueueEl();
      this.updateNavButtons();
    }
  }

  removeTrackByPageUrl(id: PlaylistId, pageUrl: string) {
    const state = this.playlists.get(id);
    if (!state) return;
    const normalized = normalizeUrl(pageUrl);
    const idx = state.tracks.findIndex((t) => normalizeUrl(t.pageUrl) === normalized);
    if (idx === -1) return;
    this.removeFromState(state, (t) => t === state.tracks[idx]);
    if (this.activeId === id) {
      this.updatePlaylistTabs();
      this.updateQueueEl();
      this.updateNavButtons();
    }
  }

  // --- Private helpers -------------------------------------------------------

  // Removes the matching tracks and moves lastIndex so next() continues where
  // it would have: when the current track goes, lastIndex moves to the first
  // survivor after it in play order, which next() then plays.
  private removeFromState(state: PlaylistState, removed: (track: PlaylistTrack) => boolean) {
    const current = state.tracks[state.lastIndex];
    let anchor = current;
    if (current && removed(current)) {
      const order = playOrder(state);
      const position = order.indexOf(state.lastIndex);
      const following = order.slice(position + 1).map((i) => state.tracks[i]!).find((t) => !removed(t));
      if (following) {
        anchor = following;
        state.nextIsCurrent = true;
      } else {
        const kept = state.tracks.filter((t) => !removed(t));
        const keptOrder = playOrder({ ...state, tracks: kept });
        anchor = kept[keptOrder[keptOrder.length - 1]!];
        state.nextIsCurrent = false;
      }
    }
    state.tracks = state.tracks.filter((t) => !removed(t));
    state.lastIndex = Math.max(0, anchor ? state.tracks.indexOf(anchor) : 0);
  }

  // Sets the playlist's order. One that has not played yet moves to the first
  // track of its new order, so it starts from the right end.
  private applyReversed(id: PlaylistId, state: PlaylistState, reversed: boolean) {
    if (state.reversed === reversed) return;
    state.reversed = reversed;
    if (state.started || state.tracks.length === 0) return;
    const first = firstPlayable(state);
    if (id === this.activeId) {
      // Never pull the bar away from a track that is playing or about to.
      if (!this.audio.paused || this.playPending) return;
      this.loadTrack(first, true);
    }
    else state.lastIndex = first;
  }

  // Returns the cart-item key for a track: pageUrl for single-track purchases
  // (where Bandcamp stores the track page URL in the sidecart), albumUrl when a
  // track page's album was added, releaseUrl for full-release purchases. This is
  // the URL used as the key in cartUrls and is the unit of selection for partial
  // checkout.
  private cartItemKeyFor(track: PlaylistTrack): string {
    if (this.cartUrls.has(normalizeUrl(track.pageUrl))) return track.pageUrl;
    if (track.albumUrl && this.cartUrls.has(normalizeUrl(track.albumUrl))) return track.albumUrl;
    return track.releaseUrl;
  }

  // A track is "in cart" if its cart-item key appears in cartUrls.
  isInCart(track: PlaylistTrack): boolean {
    return this.cartUrls.has(normalizeUrl(this.cartItemKeyFor(track)));
  }

  // Ids of the named carts a track's cart-item key has been tagged into.
  private namedCartIdsFor(track: PlaylistTrack): string[] {
    return this.namedCartMembership.get(normalizeUrl(this.cartItemKeyFor(track))) ?? [];
  }

  private active(): PlaylistState | null {
    if (this.activeId === null) return null;
    return this.playlists.get(this.activeId) ?? null;
  }

  private updatePlaylistTabs() {
    const tabs = el('div', 'bcp-tab-list');

    const ids: PlaylistId[] = ['currentpage', 'collection', 'wishlist', 'feed', 'newreleases', 'discography', 'cart'];

    for (const id of ids) {
      const state = this.playlists.get(id);
      const unavailable = this.unavailablePlaylists.get(id);
      if (!state && !unavailable) continue;
      const tab = document.createElement('button');
      tab.className = 'bcp-tab' + (id === this.activeId ? ' bcp-tab-active' : '');
      // An emptied playlist (e.g. every cart item removed) shows its reason too.
      if (state && !(state.tracks.length === 0 && unavailable)) {
        tab.textContent = state.label;
        tab.addEventListener('click', () => this.selectPlaylist(id));
      } else if (unavailable?.onLoad) {
        tab.textContent = unavailable.label;
        setTooltip(tab, unavailable.reason);
        tab.addEventListener('click', unavailable.onLoad);
      } else if (unavailable) {
        // Not `disabled`: disabled buttons ignore clicks, and the click is how
        // the reason gets shown on touch devices.
        tab.textContent = unavailable.label;
        setTooltip(tab, unavailable.reason);
        tab.classList.add('bcp-tab-unavailable', `bcp-tab-${unavailable.kind}`);
        tab.setAttribute('aria-disabled', 'true');
        tab.addEventListener('click', () => this.showToast(unavailable.reason, unavailable.kind));
      }
      tabs.appendChild(tab);
    }

    const state = this.active();
    if (state && state.tracks.length > 0) {
      const reverseBtn = btn('', 'bcp-btn bcp-icon-button bcp-reverse-btn');
      reverseBtn.append(icon('reverse'));
      reverseBtn.setAttribute('aria-label', 'Reverse playlist order');
      reverseBtn.setAttribute('aria-pressed', String(state.reversed));
      if (state.reversed) reverseBtn.classList.add('bcp-toggle-on');
      if (releaseBlocks(state.tracks).length > 1) {
        setTooltip(reverseBtn, 'Reverse playlist order: play releases last to first (tracks within a release keep their order)');
        reverseBtn.addEventListener('click', () => this.toggleReversed());
      } else {
        reverseBtn.classList.add('bcp-control-unavailable');
        reverseBtn.setAttribute('aria-disabled', 'true');
        setTooltip(reverseBtn, 'Reverse playlist order: only one release');
      }
      this.reverseSlot.replaceChildren(reverseBtn);
    } else {
      this.reverseSlot.replaceChildren();
    }

    // The playlist's status sits above the switch, where it describes it.
    this.playlistTabsEl.replaceChildren(this.statusEl, tabs);
  }

  private buildBarEl(): HTMLElement {
    const bar = document.createElement('div');
    bar.id = 'bcp-bar';

    this.artworkEl = el('img') as HTMLImageElement;
    this.artworkEl.id = 'bcp-artwork';
    this.artworkEl.alt = '';

    // Laid out like the player docked at the bottom of a Bandcamp collection:
    // the release on the left, the track and its progress in the middle.
    const trackInfo = el('div', 'bcp-track-info');
    this.releaseEl = document.createElement('a');
    this.releaseEl.className = 'bcp-release-title';
    this.releaseEl.target = '_blank';
    this.releaseEl.rel = 'noopener noreferrer';
    this.artistEl = el('div', 'bcp-track-artist');
    this.cartActionsEl = el('div', 'bcp-cart-actions');
    trackInfo.append(this.releaseEl, this.artistEl, this.cartActionsEl);

    this.playPauseBtn = btn('', 'bcp-btn bcp-btn-play');
    this.playPauseBtn.addEventListener('click', () => this.togglePlay());
    this.setPlayButton('play');

    this.titleEl = document.createElement('a');
    this.titleEl.className = 'bcp-track-title';
    this.titleEl.textContent = 'No tracks loaded';
    this.titleEl.target = '_blank';
    this.titleEl.rel = 'noopener noreferrer';

    this.currentTimeEl = el('span', 'bcp-time-current');
    this.currentTimeEl.textContent = fmtTime(0);
    this.totalTimeEl = el('span', 'bcp-time-total');
    this.totalTimeEl.textContent = fmtTime(0);
    const time = el('div', 'bcp-time');
    time.append(this.currentTimeEl, ' / ', this.totalTimeEl);

    const trackRow = el('div', 'bcp-track-row');
    trackRow.append(this.titleEl, time);

    this.seekBar = el('input', 'bcp-range bcp-seek') as HTMLInputElement;
    this.seekBar.type = 'range';
    this.seekBar.min = '0';
    this.seekBar.max = '100';
    this.setSeekPercent(0);
    this.seekBar.addEventListener('mousedown', () => {
      this.seeking = true;
      // Listened for on the whole window, so letting go off the bar still seeks.
      window.addEventListener('mouseup', () => {
        if (!this.seeking) return;
        this.seeking = false;
        this.commitSeek(parseFloat(this.seekBar.value) / 100);
      }, { once: true });
    });
    this.seekBar.addEventListener('input', () => updateRangeFill(this.seekBar));

    this.waveformCanvas = this.buildWaveformCanvas();
    this.waveformLoadingEl = el('span', 'bcp-spinner bcp-waveform-loading');
    this.waveformLoadingEl.hidden = true;
    setTooltip(this.waveformLoadingEl, 'Loading the waveform');
    const seekRow = el('div', 'bcp-seek-row');
    seekRow.append(this.seekBar, this.waveformCanvas, this.waveformLoadingEl);

    this.prevBtn = btn('', 'bcp-btn bcp-nav-btn');
    this.prevBtn.setAttribute('aria-label', 'Previous');
    this.prevBtn.append(icon('previous'));
    this.prevBtn.addEventListener('click', () => this.prev());

    this.nextBtn = btn('', 'bcp-btn bcp-nav-btn');
    this.nextBtn.setAttribute('aria-label', 'Next');
    this.nextBtn.append(icon('next'));
    this.nextBtn.addEventListener('click', () => this.next());

    const transport = el('div', 'bcp-transport');
    transport.append(this.prevBtn, this.playPauseBtn, this.nextBtn);

    const progress = el('div', 'bcp-progress');
    progress.append(trackRow, seekRow);
    this.progressEl = progress;

    const center = el('div', 'bcp-center');
    center.append(transport, progress);

    this.tempoSlider = el('input', 'bcp-range bcp-tempo') as HTMLInputElement;
    this.tempoSlider.type = 'range';
    this.tempoSlider.step = '0.001';
    this.tempoSlider.addEventListener('input', () => {
      this.playbackRate = parseFloat(this.tempoSlider.value);
      this.audio.playbackRate = this.playbackRate;
      this.onTempoChangedByUser();
      this.updateTempoUI();
    });

    this.tempoResetBtn = btn('+0.0%', 'bcp-btn bcp-tempo-btn bcp-tempo-reset-btn');
    setTooltip(this.tempoResetBtn, 'Reset tempo');
    this.tempoResetBtn.addEventListener('click', () => {
      this.playbackRate = 1;
      this.audio.playbackRate = 1;
      this.onTempoChangedByUser();
      this.updateTempoUI();
    });

    this.tempoRangeBtn = btn('±10', 'bcp-btn bcp-tempo-btn bcp-tempo-range-btn');
    setTooltip(this.tempoRangeBtn, 'Cycle tempo range');
    this.tempoRangeBtn.addEventListener('click', () => {
      this.tempoRangeIndex = (this.tempoRangeIndex + 1) % TEMPO_RANGES.length;
      const range = TEMPO_RANGES[this.tempoRangeIndex]!;
      this.playbackRate = Math.max(range.min, Math.min(range.max, this.playbackRate));
      this.audio.playbackRate = this.playbackRate;
      chrome.storage.local.set({ tempoRangeIndex: this.tempoRangeIndex });
      this.onTempoChangedByUser();
      this.updateTempoUI();
    });

    this.tempoMTBtn = btn('MT', 'bcp-btn bcp-tempo-btn');
    setTooltip(this.tempoMTBtn, 'Master Tempo (pitch lock)');
    this.tempoMTBtn.addEventListener('click', () => {
      this.preservesPitch = !this.preservesPitch;
      this.audio.preservesPitch = this.preservesPitch;
      chrome.storage.local.set({ preservesPitch: this.preservesPitch });
      this.updateTempoUI();
    });

    const tempoLabel = el('span', 'bcp-tempo-label');
    tempoLabel.textContent = 'Tempo';
    this.bpmBtn = btn('BPM', 'bcp-btn bcp-tempo-btn bcp-bpm-btn');
    this.bpmBtn.hidden = true;
    this.bpmBtn.setAttribute('aria-expanded', 'false');
    this.bpmBtn.setAttribute('aria-controls', 'bcp-tempo-panel');
    this.bpmBtn.addEventListener('click', () => this.toggleTempoPanel());

    const tempoArea = el('div', 'bcp-tempo-area');
    tempoArea.append(tempoLabel, this.tempoSlider, this.tempoResetBtn, this.tempoRangeBtn, this.tempoMTBtn, this.bpmBtn);

    this.queueToggleBtn = btn('', 'bcp-btn bcp-icon-button bcp-queue-toggle');
    this.queueToggleBtn.append(icon('queue'));
    setTooltip(this.queueToggleBtn, 'Toggle queue');
    this.queueToggleBtn.setAttribute('aria-label', 'Toggle queue');
    this.queueToggleBtn.setAttribute('aria-pressed', 'false');
    this.queueToggleBtn.addEventListener('click', () => this.toggleQueue());

    this.statusEl = el('div', 'bcp-status');
    this.statusEl.dataset.tooltipWhen = 'cut-off';

    this.playlistTabsEl = el('div');
    this.playlistTabsEl.id = 'bcp-tabs';

    this.reverseSlot = el('div', 'bcp-reverse-slot');

    const side = el('div', 'bcp-side');
    side.append(tempoArea, this.queueToggleBtn, this.reverseSlot);

    bar.append(this.artworkEl, trackInfo, this.playlistTabsEl, center, side);

    return bar;
  }

  private buildQueueEl(): HTMLElement {
    const queue = document.createElement('div');
    queue.id = 'bcp-queue';
    return queue;
  }

  private updateQueueEl() {
    const state = this.active();
    this.queueEl.innerHTML = '';
    this.queueBpmEls.clear();
    if (!state) return;

    playOrder(state).forEach((i, position) => {
      const track = state.tracks[i]!;
      const item = el('div', 'bcp-queue-item');
      if (i === state.lastIndex) item.classList.add('bcp-active');
      if (track.unplayable) item.classList.add('bcp-unplayable');

      const num = el('div', 'bcp-queue-num');
      num.textContent = String(position + 1);

      const text = el('div', 'bcp-queue-text');
      const title = el('div', 'bcp-queue-title');
      title.textContent = track.trackTitle || '(untitled)';
      const sub = el('div', 'bcp-queue-sub');
      sub.textContent = [track.artist, track.albumTitle].filter(Boolean).join(' — ');
      text.append(title, sub);

      item.append(num, text);

      if (this.tempoShown) {
        const bpmEl = el('div', 'bcp-queue-bpm');
        this.queueBpmEls.set(track, bpmEl);
        this.renderQueueBpm(track, bpmEl);
        item.append(bpmEl);
      }

      const inCart = this.isInCart(track);
      if (inCart) {
        const marker = el('div', 'bcp-queue-cart-marker');
        marker.textContent = '✓';
        setTooltip(marker, 'In cart');
        item.append(marker);
      }

      const onTagTrack = this.onTagTrack;
      if (onTagTrack && inCart) {
        const tagIds = this.namedCartIdsFor(track);
        const tagBtn = btn('🏷', 'bcp-queue-tag-btn');
        setTooltip(tagBtn, tagIds.length > 0
          ? `In: ${tagIds.map((id) => this.namedCarts.find((c) => c.id === id)?.name).filter(Boolean).join(', ')}`
          : 'Add to a named cart');
        if (tagIds.length > 0) tagBtn.classList.add('bcp-queue-tag-btn-active');
        tagBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          onTagTrack(track, this.cartItemKeyFor(track));
        });
        item.append(tagBtn);
      }

      if (track.unplayable) {
        const hint = el('div', 'bcp-no-stream');
        hint.textContent = '⚠ no stream';
        item.append(hint);
      } else {
        item.addEventListener('click', () => {
          this.loadTrack(i);
          void this.startPlayback({});
        });
      }

      this.queueEl.appendChild(item);
    });
  }

  private loadTrack(index: number, silent = false) {
    const state = this.active();
    if (!state) return;
    this.cancelPendingPlay();

    state.lastIndex = index;
    state.nextIsCurrent = false;
    const track = state.tracks[index];
    if (!track) return;

    this.onTrackChange?.(this.activeId!, index);

    // Only reload when the stream URL actually changes. Keeping the same src
    // preserves the current playback position across pause/resume cycles (e.g.
    // when the native Bandcamp player triggers a play event for a track the
    // bottom player already has loaded mid-way through). The loaded track also
    // counts as unchanged when a refresh gave it a new link, e.g. while
    // preloading another track of its release, so it isn't restarted.
    const isLoaded = track === this.sourceTrack || track.streamUrl === this.audio.src;
    const needsReload = !track.streamUrl || track.unplayable || !isLoaded;

    this.artworkEl.src = track.artworkUrl || '';
    this.titleEl.textContent = track.trackTitle || '(untitled)';
    this.titleEl.href = track.pageUrl;
    this.releaseEl.textContent = track.albumTitle || track.trackTitle || '(untitled)';
    this.releaseEl.href = track.releaseUrl;
    this.artistEl.textContent = track.artist ? `by ${track.artist}` : '';
    if (needsReload) {
      this.currentTimeEl.textContent = fmtTime(0);
      this.setSeekPercent(0);
    }
    this.totalTimeEl.textContent = fmtTime(track.durationSec);
    this.updateNavButtons();
    this.updateQueueEl();
    this.updateCartActions(track);
    this.updateMediaSessionMetadata(track);
    if (track !== this.tapTrack) this.resetTaps();
    if (this.tempoPanelVisible) this.tempoAnalyzer?.analyse(track);
    this.applyKeepBpm();
    this.renderTempo();
    void this.waveformLoader?.loadStored(track);
    this.renderWaveform();

    if (!silent && this.activeId === 'currentpage') {
      this.onCurrentPageTrackChange?.(track.pageUrl);
    }

    if (track.unplayable || !track.streamUrl) {
      this.setPlayButton('play');
      this.playPauseBtn.disabled = true;
      return;
    }

    this.playPauseBtn.disabled = false;
    if (!needsReload) {
      this.sourceTrack = track;
    } else if (!this.onRefreshStream || isStreamFresh(track)) {
      this.setSource(track);
    } else {
      // startPlayback fetches a fresh link first; loading this one could only fail.
      this.audio.removeAttribute('src');
      this.audio.load();
      this.sourceTrack = null;
    }
  }

  currentTrack(): PlaylistTrack | null {
    const state = this.active();
    return state?.tracks[state.lastIndex] ?? null;
  }

  private setSource(track: PlaylistTrack, startAt = 0) {
    const url = track.streamUrl ?? '';
    const standby = this.preloaded.get(url);
    this.preloaded.delete(url);
    if (standby && !standby.error) {
      const previous = this.audio;
      this.audio = standby;
      previous.pause();
      unloadAudio(previous);
      // Its 'loadedmetadata' fired while it was on standby, so it was ignored.
      if (isFinite(standby.duration)) this.totalTimeEl.textContent = fmtTime(standby.duration);
    } else {
      if (standby) unloadAudio(standby);
      this.audio.src = url;
      this.audio.load();
    }
    this.audio.currentTime = startAt;
    this.audio.playbackRate = this.playbackRate;
    this.audio.preservesPitch = this.preservesPitch;
    this.sourceTrack = track;
  }

  private cancelPendingPlay() {
    this.playRequestId++;
    if (!this.playPending) return;
    this.playPending = false;
    this.setPlayButton('play');
  }

  // Plays `track` (the current track by default), first fetching a fresh
  // stream link when the one we have may have expired. `skip` is the direction
  // to move in when the refresh shows the track can no longer be streamed.
  private async startPlayback(options: {
    track?: PlaylistTrack;
    forceRefresh?: boolean;
    skip?: 1 | -1;
  }): Promise<void> {
    const track = options.track ?? this.currentTrack();
    if (!track?.streamUrl || track.unplayable) return;
    const state = this.active();
    if (state) state.started = true;
    const isLoaded = track === this.sourceTrack;
    // A newer link for the playing track would only interrupt it.
    if (isLoaded && !this.audio.paused && !options.forceRefresh) return;
    const requestId = ++this.playRequestId;
    let refreshed = false;

    if (this.onRefreshStream && (options.forceRefresh || !isStreamFresh(track))) {
      this.playPending = true;
      this.setPlayButton('loading');
      try {
        await this.onRefreshStream(track, !!options.forceRefresh);
        refreshed = true;
      } catch (err) {
        log.warn('[bcp] Could not refresh stream link', err);
      }
      if (requestId !== this.playRequestId) return;
      this.playPending = false;
      if (track.unplayable || !track.streamUrl) {
        this.showUnplayable(track, options.skip);
        return;
      }
      this.updateQueueEl();
      this.updateNavButtons();
    }

    if (refreshed || !isLoaded) {
      this.setSource(track, isLoaded ? this.audio.currentTime : 0);
    }
    this.audio.play().catch((err: unknown) => {
      log.warn(err);
      if (this.audio.paused) this.setPlayButton('play');
    });
  }

  private showUnplayable(track: PlaylistTrack, skip?: 1 | -1) {
    this.setPlayButton('play');
    const state = this.active();
    const index = state ? state.tracks.indexOf(track) : -1;
    if (index === -1) {
      // The track was removed from the playlist while loaded; carry on from the current one.
      if (skip === 1) this.next();
      else if (skip === -1) this.prev();
      return;
    }
    this.loadTrack(index, true);
    if (!skip) return;
    const nextIndex = this.stepPlayable(index, skip);
    if (nextIndex === -1) return;
    this.loadTrack(nextIndex);
    void this.startPlayback({ skip });
  }

  get currentPlaylistId(): PlaylistId | null {
    return this.activeId;
  }

  // Also true while a play waits for a fresh stream link.
  get isPlayingOrPending(): boolean {
    return !this.audio.paused || this.playPending;
  }

  get currentTime(): number {
    return this.audio.currentTime;
  }

  // Counts every start of playback, so a caller can tell whether the user
  // started something while it was waiting.
  get playStartCount(): number {
    return this.playStarts;
  }

  // Re-reads which tracks are playable after their details were updated in place.
  refreshTrackAvailability() {
    this.updateQueueEl();
    this.updateNavButtons();
    const track = this.currentTrack();
    if (track && this.audio.paused && !this.playPending) {
      this.playPauseBtn.disabled = track.unplayable || !track.streamUrl;
    }
  }

  private setPlayButton(state: 'play' | 'pause' | 'loading') {
    if (state === 'loading') {
      const spinner = document.createElement('span');
      spinner.className = 'bcp-spinner';
      this.playPauseBtn.replaceChildren(spinner);
      this.playPauseBtn.setAttribute('aria-label', 'Loading');
    } else {
      this.playPauseBtn.replaceChildren(icon(state));
      this.playPauseBtn.setAttribute('aria-label', state === 'play' ? 'Play' : 'Pause');
    }
  }

  private reflectPlaybackState(playing: boolean) {
    this.setPlayButton(playing ? 'pause' : 'play');
    // Every way playback stops ends up here, not all of them in a 'pause' event.
    if (!playing) this.waveformLoader?.pause();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    }
    this.onPlayStateChange?.(playing);
  }

  // Every element is bound once; only the one currently in `this.audio`
  // reacts, so standby elements buffering upcoming tracks stay silent.
  private createAudio(): HTMLAudioElement {
    const audio = new Audio();
    const on = (type: keyof HTMLMediaElementEventMap, listener: () => void) => {
      audio.addEventListener(type, () => {
        if (audio === this.audio) listener();
      });
    };
    this.bindAudioEvents(on);
    return audio;
  }

  // Fetches fresh links for the next few tracks and starts buffering them, so
  // skipping ahead waits on neither a release-page fetch nor a cold stream.
  private async preloadUpcoming() {
    const runId = ++this.preloadRunId;
    const upcoming = this.upcomingTracks();
    let refreshed = false;
    for (const track of upcoming) {
      if (!this.onRefreshStream || isStreamFresh(track)) continue;
      if (Date.now() < (this.preloadRetryAt.get(track) ?? 0)) continue;
      try {
        await this.onRefreshStream(track, false, true);
        refreshed = true;
      } catch (err) {
        log.warn('[bcp] Could not preload stream link', err);
      }
      if (!isStreamFresh(track)) this.preloadRetryAt.set(track, Date.now() + PRELOAD_RETRY_AFTER_MS);
      if (runId !== this.preloadRunId) return;
    }
    if (refreshed) {
      this.updateQueueEl();
      this.updateNavButtons();
    }
    // Their BPMs are ready by the time they play, which "Keep BPM" needs.
    for (const track of upcoming) this.tempoAnalyzer?.analyse(track, { bulk: true });

    const streamable = this.streamableTracks(upcoming);
    // Their waveforms show as soon as they start.
    this.waveformLoader?.prefetch(this.waveformAheadTracks(upcoming));

    const wanted = streamable.map((t) => t.streamUrl!);
    for (const [url, standby] of this.preloaded) {
      if (wanted.includes(url)) continue;
      unloadAudio(standby);
      this.preloaded.delete(url);
    }
    for (const url of wanted) {
      if (this.preloaded.has(url) || url === this.audio.src) continue;
      const standby = this.createAudio();
      standby.preload = 'auto';
      standby.src = url;
      this.preloaded.set(url, standby);
    }
  }

  private clearPreloaded() {
    this.preloadRunId++;
    this.waveformLoader?.prefetch([]);
    for (const standby of this.preloaded.values()) unloadAudio(standby);
    this.preloaded.clear();
  }

  // Only tracks with a working link: one whose refresh just failed is left
  // alone, like its buffering.
  private streamableTracks(tracks: PlaylistTrack[]): PlaylistTrack[] {
    return tracks.filter((track) => !track.unplayable && track.streamUrl && (!this.onRefreshStream || isStreamFresh(track)));
  }

  // The upcoming tracks whose waveforms load ahead: those with a working link,
  // or a stale one that isn't waiting after a failed refresh (the loader
  // refreshes it). So the list stays the same when a track plays and once
  // preloadUpcoming has refreshed links, and the loader keeps what it loads.
  private waveformAheadTracks(upcoming: PlaylistTrack[]): PlaylistTrack[] {
    const fresh = new Set(this.streamableTracks(upcoming));
    return upcoming
      .filter((track) => fresh.has(track) || (!track.unplayable && Date.now() >= (this.preloadRetryAt.get(track) ?? 0)))
      .slice(0, WAVEFORM_PREFETCH_AHEAD);
  }

  private upcomingTracks(): PlaylistTrack[] {
    const state = this.active();
    if (!state) return [];
    const upcoming: PlaylistTrack[] = [];
    let index = this.nextIndex(state);
    while (upcoming.length < PRELOAD_AHEAD) {
      if (index === -1) break;
      upcoming.push(state.tracks[index]!);
      index = this.stepPlayable(index, 1);
    }
    return upcoming;
  }

  private bindAudioEvents(on: (type: keyof HTMLMediaElementEventMap, listener: () => void) => void) {
    on('play', () => {
      this.playStarts++;
      this.reflectPlaybackState(true);
      this.onPlaybackStart?.();
    });

    on('pause', () => {
      this.reflectPlaybackState(false);
    });

    on('timeupdate', () => {
      if (this.seeking || !isFinite(this.audio.duration)) return;
      this.currentTimeEl.textContent = fmtTime(this.audio.currentTime);
      this.setSeekPercent((this.audio.currentTime / this.audio.duration) * 100);
    });

    on('loadedmetadata', () => {
      this.totalTimeEl.textContent = fmtTime(this.audio.duration);
      // The waveform spreads over the track's real length once it is known.
      this.renderWaveform();
    });

    on('ended', () => {
      this.next();
    });

    on('playing', () => {
      this.streamRetriedFor = null;
      // Detected once it plays rather than when cued, so opening a page
      // downloads nothing extra.
      if (this.sourceTrack) this.tempoAnalyzer?.analyse(this.sourceTrack);
      if (this.sourceTrack) this.waveformLoader?.setPlaying(this.sourceTrack, this.waveformAheadTracks(this.upcomingTracks()));
      void this.preloadUpcoming();
    });

    on('error', () => {
      if (!this.audio.getAttribute('src')) return;
      log.warn('[bcp] Audio error for track', this.active()?.lastIndex, this.audio.error);
      // The link may have expired mid-session; fetch a fresh one once before
      // skipping the track.
      const track = this.sourceTrack;
      if (track && this.onRefreshStream && this.streamRetriedFor !== track) {
        this.streamRetriedFor = track;
        void this.startPlayback({ track, forceRefresh: true, skip: 1 });
        return;
      }
      this.next();
    });
  }

  // The browser's own title tooltips take about a second to show, and a page
  // can't shorten that, so the player's controls carry their text in
  // data-tooltip instead (see setTooltip) and the player shows it after a short
  // pause.
  private setupTooltips() {
    const tooltip = el('div', 'bcp-tooltip');
    tooltip.setAttribute('aria-hidden', 'true');
    this.wrapper.appendChild(tooltip);

    let target: HTMLElement | null = null;
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    // Moving straight from one tooltip to the next shows it without the pause.
    let lastHiddenAt = 0;
    const visible = () => tooltip.classList.contains('bcp-tooltip-visible');

    const hide = () => {
      clearTimeout(showTimer);
      if (visible()) lastHiddenAt = Date.now();
      tooltip.classList.remove('bcp-tooltip-visible');
    };

    const show = () => {
      const text = target?.isConnected ? target.dataset.tooltip : undefined;
      if (!target || !text) {
        hide();
        return;
      }
      // Only when it changed: replacing the text is itself a mutation the
      // observer below would answer.
      if (tooltip.textContent !== text) tooltip.textContent = text;
      // Measured at the left edge, where nothing squeezes its width.
      tooltip.style.left = '0px';
      // Above the element, or below it when there's no room, kept on screen.
      const anchor = target.getBoundingClientRect();
      const { width, height } = tooltip.getBoundingClientRect();
      const left = Math.min(Math.max(anchor.left + anchor.width / 2 - width / 2, 8), window.innerWidth - width - 8);
      const top = anchor.top - height - 6 >= 8 ? anchor.top - height - 6 : anchor.bottom + 6;
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
      tooltip.classList.add('bcp-tooltip-visible');
    };

    this.wrapper.addEventListener('mouseover', (e) => {
      const next = (e.target as Element).closest<HTMLElement>('[data-tooltip]');
      if (next === target) return;
      hide();
      target = next && this.wrapper.contains(next) ? next : null;
      if (!target) return;
      // Text that only needs a tooltip when it's cut short, like the status line.
      if (target.dataset.tooltipWhen === 'cut-off' && target.scrollWidth <= target.clientWidth) return;
      showTimer = setTimeout(show, Date.now() - lastHiddenAt < 300 ? 0 : 250);
    });
    this.wrapper.addEventListener('mouseleave', () => {
      hide();
      target = null;
    });
    // A click acts on the control, so its tooltip stays away until the pointer
    // moves on to another one.
    this.wrapper.addEventListener('mousedown', hide);
    // Follows the hovered element while its tooltip shows: hides it when the
    // element is rebuilt or removed (the tabs on every loading tick, the queue),
    // and shows its new text when that changes.
    new MutationObserver(() => {
      if (!target || !visible()) return;
      if (!target.isConnected || !target.dataset.tooltip) hide();
      else if (target.dataset.tooltip !== tooltip.textContent) show();
    }).observe(this.wrapper, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-tooltip'] });
  }

  private setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', () => this.play());
    navigator.mediaSession.setActionHandler('pause', () => this.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => this.prev());
    navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.seekTime !== undefined) this.audio.currentTime = details.seekTime;
    });
  }

  private updateMediaSessionMetadata(track: PlaylistTrack) {
    if (!('mediaSession' in navigator)) return;
    const artwork = track.artworkUrl
      ? [{ src: track.artworkUrl }]
      : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.trackTitle || '(untitled)',
      artist: track.artist || '',
      album: track.albumTitle || '',
      artwork,
    });
  }

  // Makes the space bar play and pause the bottom player, for pages where
  // Bandcamp has no player of its own to do it (a fan's collection, wishlist
  // or feed, a label page, the cart). On a release page Bandcamp's player
  // handles the space bar, and native-sync passes that on. Returns a callback
  // that stops it.
  enableSpacebarPlayPause(): () => void {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (usesSpaceBar(event.target)) return;
      // Nothing to play: the space bar scrolls the page, as usual.
      const track = this.currentTrack();
      if (!track || this.playPauseBtn.disabled) return;
      event.preventDefault();
      // Held down, it would toggle on every repeat.
      if (event.repeat) return;
      this.togglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }

  private togglePlay() {
    if (this.playPending) {
      this.pause();
    } else if (this.audio.paused) {
      this.play();
    } else {
      this.audio.pause();
    }
  }

  private next() {
    const state = this.active();
    if (!state) return;
    const nextIndex = this.nextIndex(state);
    if (nextIndex !== -1) {
      this.loadTrack(nextIndex);
      void this.startPlayback({ skip: 1 });
    }
  }

  private prev() {
    const state = this.active();
    if (!state) return;
    const prevIndex = this.stepPlayable(state.lastIndex, -1);
    if (prevIndex !== -1) {
      this.loadTrack(prevIndex);
      void this.startPlayback({ skip: -1 });
    }
  }

  // The track next() plays, or -1 when there is none.
  private nextIndex(state: PlaylistState): number {
    if (state.nextIsCurrent && !state.tracks[state.lastIndex]?.unplayable) return state.lastIndex;
    return this.stepPlayable(state.lastIndex, 1);
  }

  // The index of the first playable track after (dir 1) or before (dir -1)
  // `fromIndex` in play order, or -1 when there is none.
  private stepPlayable(fromIndex: number, dir: 1 | -1): number {
    const state = this.active();
    if (!state) return -1;
    const order = playOrder(state);
    let position = order.indexOf(fromIndex) + dir;
    while (position >= 0 && position < order.length) {
      const index = order[position]!;
      if (!state.tracks[index]!.unplayable) return index;
      position += dir;
    }
    return -1;
  }

  private toggleReversed() {
    const state = this.active();
    if (!state || this.activeId === null) return;
    const id = this.activeId;
    this.applyReversed(id, state, !state.reversed);
    this.reversedPlaylists = { ...this.reversedPlaylists, [id]: state.reversed };
    // Read before writing, so a choice made in another tab is kept.
    chrome.storage.local.get('reversedPlaylists', (result) => {
      const saved = (result['reversedPlaylists'] ?? {}) as Partial<Record<PlaylistId, boolean>>;
      chrome.storage.local.set({ reversedPlaylists: { ...saved, [id]: state.reversed } });
    });
    this.clearPreloaded();
    if (!this.audio.paused) void this.preloadUpcoming();
    this.updatePlaylistTabs();
    this.updateQueueEl();
    this.updateNavButtons();
  }

  private updateNavButtons() {
    const state = this.active();
    if (!state) {
      this.prevBtn.disabled = true;
      this.nextBtn.disabled = true;
      return;
    }
    this.prevBtn.disabled = this.stepPlayable(state.lastIndex, -1) === -1;
    this.nextBtn.disabled = this.nextIndex(state) === -1;
  }

  private toggleQueue() {
    this.queueVisible = !this.queueVisible;
    this.queueEl.classList.toggle('bcp-visible', this.queueVisible);
    this.queueToggleBtn.classList.toggle('bcp-toggle-on', this.queueVisible);
    this.queueToggleBtn.setAttribute('aria-pressed', String(this.queueVisible));
    if (this.queueVisible) this.scrollQueueToActive();
  }

  private togglePlayer() {
    this.playerVisible = !this.playerVisible;
    this.wrapper.classList.toggle('bcp-collapsed', !this.playerVisible);
    this.collapseBtn.textContent = this.playerVisible ? 'Hide player ▼' : 'Show player ▲';
    if (this.playerVisible && this.queueVisible) this.scrollQueueToActive();
  }

  // Centres the playing track in the queue. Sets the queue's own scrollTop
  // rather than using scrollIntoView, which would also scroll the page.
  private scrollQueueToActive() {
    const item = this.queueEl.querySelector<HTMLElement>('.bcp-queue-item.bcp-active');
    if (!item) return;
    const offset = item.getBoundingClientRect().top - this.queueEl.getBoundingClientRect().top;
    this.queueEl.scrollTop += offset - (this.queueEl.clientHeight - item.offsetHeight) / 2;
  }

  private updateCartActions(track: PlaylistTrack) {
    this.cartActionsEl.innerHTML = '';
    this.appendCartButtons(track);

    // Behind the cart buttons, whichever of them the track gets.
    if (this.activeId === 'wishlist' && this.onWishlistRemove) {
      const unwishBtn = btn('- Wishlist', 'bcp-cart-action-btn bcp-remove-btn');
      setTooltip(unwishBtn, 'Remove from your wishlist');
      unwishBtn.addEventListener('click', async () => {
        const releaseLabel = track.albumTitle || track.trackTitle || 'this release';
        const confirmed = await this.showConfirm('Remove from wishlist', `Remove "${releaseLabel}" from your wishlist?`);
        if (!confirmed) return;
        unwishBtn.disabled = true;
        let removed = false;
        try {
          removed = (await this.onWishlistRemove?.(track)) ?? false;
        } catch (err) {
          this.showToast(`Remove from wishlist failed: ${String(err)}`, 'error');
        } finally {
          // A removed track can play on, but is off the wishlist now.
          if (removed) unwishBtn.remove();
          else unwishBtn.disabled = false;
        }
      });
      this.cartActionsEl.append(unwishBtn);
    }
  }

  private appendCartButtons(track: PlaylistTrack) {
    if (!track.releaseId) return;

    if (this.isInCart(track)) {
      // Determine which URL the cart holds: individual track adds use track.pageUrl,
      // release/album adds use track.releaseUrl.
      const cartItemUrl = this.cartItemKeyFor(track);
      // If the individual track URL is NOT in cartUrls the album was purchased as a whole.
      const inCartAsAlbum = !this.cartUrls.has(normalizeUrl(track.pageUrl));

      const removeBtn = btn('Remove', 'bcp-cart-action-btn bcp-remove-btn');
      removeBtn.addEventListener('click', async () => {
        const releaseLabel = track.albumTitle || track.trackTitle || 'this release';
        const confirmed = await this.showConfirm(
          'Remove from cart',
          `Remove "${releaseLabel}" from your cart?`
        );
        if (!confirmed) return;
        removeBtn.disabled = true;
        await this.onCartRemove?.(track, cartItemUrl);
        removeBtn.disabled = false;
      });

      // Remove already says it's in the cart, so the badge only shows when
      // "Add to named cart" doesn't (incognito), for lack of room for both.
      if (!this.onTagTrack) {
        const badge = el('span', 'bcp-in-cart-badge');
        badge.textContent = inCartAsAlbum ? '✓ In cart (full album)' : '✓ In cart';
        this.cartActionsEl.append(badge);
      }
      this.cartActionsEl.append(removeBtn);
    } else {
      // Always show both buttons so the layout is the same for every track.
      // A single-track release is added through "+ Track" (the track is the
      // release); its "+ Release" adds the album the track page links to, and is
      // greyed out when there is none. An album track without a track id can
      // only be bought as part of the release.
      const isAlbum = track.releaseType === 'album';
      const canAddRelease = isAlbum || !!track.albumUrl;
      const trackAddType: 'track' | 'release' | null = !isAlbum
        ? 'release'
        : track.trackId !== null ? 'track' : null;

      // An owned album has nothing left to buy. An owned single track, or an
      // album track bought on its own, can still be on an album the fan
      // doesn't own, so "+ Release" stays.
      const ownedBadge = el('span', 'bcp-in-cart-badge');
      ownedBadge.textContent = '✓ Purchased';
      if (track.owned && isAlbum) {
        this.cartActionsEl.append(ownedBadge);
        return;
      }

      const addTrackBtn = btn('+ Track', 'bcp-cart-action-btn');
      if (trackAddType !== null && track.purchasable) {
        addTrackBtn.addEventListener('click', async () => {
          addTrackBtn.disabled = true;
          const ok = await this.onCartAdd?.(track, trackAddType);
          if (ok === false) {
            addTrackBtn.classList.add('bcp-disabled');
          } else {
            addTrackBtn.disabled = false;
          }
        });
      } else {
        addTrackBtn.classList.add('bcp-disabled');
      }

      const addReleaseBtn = btn('+ Release', 'bcp-cart-action-btn');
      if (canAddRelease) {
        addReleaseBtn.addEventListener('click', async () => {
          addReleaseBtn.disabled = true;
          await this.onCartAdd?.(track, isAlbum ? 'release' : 'album');
          addReleaseBtn.disabled = false;
        });
      } else {
        addReleaseBtn.classList.add('bcp-disabled');
      }

      const trackOwned = track.owned || track.trackOwned;
      this.cartActionsEl.append(trackOwned ? ownedBadge : addTrackBtn, addReleaseBtn);
    }

    // Named-cart tagging only makes sense for items in the real Bandcamp cart,
    // on whichever tab they're playing from.
    if (this.onTagTrack && this.isInCart(track)) {
      this.cartActionsEl.appendChild(this.buildTagButton(track));
    }
  }

  private buildTagButton(track: PlaylistTrack): HTMLButtonElement {
    const ids = this.namedCartIdsFor(track);
    const tagBtn = btn(
      ids.length > 0 ? `In ${ids.length} named cart${ids.length !== 1 ? 's' : ''}` : 'Add to named cart',
      'bcp-cart-action-btn bcp-tag-btn'
    );
    if (ids.length > 0) {
      const names = ids.map((id) => this.namedCarts.find((c) => c.id === id)?.name).filter(Boolean);
      setTooltip(tagBtn, `In: ${names.join(', ')}`);
      tagBtn.classList.add('bcp-tag-btn-active');
    }
    tagBtn.addEventListener('click', () => this.onTagTrack?.(track, this.cartItemKeyFor(track)));
    return tagBtn;
  }

  private showConfirm(title: string, body: string): Promise<boolean> {
    return new Promise((resolve) => {
      const backdrop = el('div', 'bcp-modal-backdrop');

      const modal = el('div', 'bcp-modal');

      const titleEl = el('div', 'bcp-modal-title');
      titleEl.textContent = title;

      const bodyEl = el('div', 'bcp-modal-body');
      bodyEl.textContent = body;

      const actions = el('div', 'bcp-modal-actions');
      const cancelBtn = btn('Cancel', 'bcp-modal-btn');
      const confirmBtn = btn('Remove', 'bcp-modal-btn bcp-modal-btn-destructive');

      const close = (result: boolean) => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        resolve(result);
      };

      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') close(false);
      };

      cancelBtn.addEventListener('click', () => close(false));
      confirmBtn.addEventListener('click', () => close(true));
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close(false);
      });
      document.addEventListener('keydown', onKey);

      actions.append(cancelBtn, confirmBtn);
      modal.append(titleEl, bodyEl, actions);
      backdrop.appendChild(modal);
      document.body.appendChild(backdrop);
    });
  }

  // --- Tempo analysis (BPM) ------------------------------------------------

  private buildTempoPanel(): HTMLElement {
    const panel = el('div');
    panel.id = 'bcp-tempo-panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Tempo and BPM');
    // Keys typed into its fields mustn't reach Bandcamp's own shortcuts.
    panel.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.toggleTempoPanel(false);
    });

    const header = el('div', 'bcp-tempo-panel-header');
    const heading = el('div', 'bcp-tempo-panel-heading');
    heading.textContent = 'Tempo';
    this.tempoPanelTrackEl = el('div', 'bcp-tempo-panel-track');
    const closeBtn = btn('✕', 'bcp-btn bcp-tempo-panel-close');
    closeBtn.setAttribute('aria-label', 'Close tempo panel');
    closeBtn.addEventListener('click', () => this.toggleTempoPanel(false));
    header.append(heading, this.tempoPanelTrackEl, closeBtn);

    // The track's own BPM: detected, or typed, halved, doubled or tapped.
    this.trackBpmInput = bpmInput('Track BPM');
    this.trackBpmInput.addEventListener('change', () => {
      const track = this.currentTrack();
      const bpm = parseFloat(this.trackBpmInput.value);
      if (track && bpm > 0) this.tempoAnalyzer?.setBpm(track, bpm);
      else this.renderTempo();
    });
    this.halveBpmBtn = btn('÷2', 'bcp-btn bcp-tempo-panel-btn');
    setTooltip(this.halveBpmBtn, 'Halve the BPM (it was detected at double time)');
    this.halveBpmBtn.addEventListener('click', () => this.scaleTrackBpm(0.5));
    this.doubleBpmBtn = btn('×2', 'bcp-btn bcp-tempo-panel-btn');
    setTooltip(this.doubleBpmBtn, 'Double the BPM (it was detected at half time)');
    this.doubleBpmBtn.addEventListener('click', () => this.scaleTrackBpm(2));
    this.detectBpmBtn = btn('Detect', 'bcp-btn bcp-tempo-panel-btn');
    this.detectBpmBtn.addEventListener('click', () => {
      const track = this.currentTrack();
      if (track) this.tempoAnalyzer?.analyse(track, { force: true });
    });
    const trackRow = tempoRow('Track', this.trackBpmInput, unit(), this.halveBpmBtn, this.doubleBpmBtn, this.detectBpmBtn);
    this.tempoNoteEl = el('div', 'bcp-tempo-note');

    // The BPM it is heard at; typing one moves the tempo slider to match.
    this.playingBpmInput = bpmInput('Playing at BPM');
    this.playingBpmInput.addEventListener('change', () => {
      const target = parseFloat(this.playingBpmInput.value);
      const bpm = this.currentTempo()?.bpm;
      if (bpm && target > 0) {
        this.setPlaybackRate(rateForTargetBpm(bpm, target));
        if (this.keptBpm !== null) this.keptBpm = effectiveBpm(bpm, this.playbackRate);
      }
      this.renderTempo();
    });
    this.playingPercentEl = el('span', 'bcp-tempo-percent');
    const playingRow = tempoRow('Playing at', this.playingBpmInput, unit(), this.playingPercentEl);

    this.tapBtn = btn('Tap', 'bcp-btn bcp-tempo-panel-btn bcp-tap-btn');
    setTooltip(this.tapBtn, 'Tap along with the beat to measure the BPM');
    this.tapBtn.addEventListener('pointerdown', (e) => {
      // On press rather than click, so the timing follows the finger.
      e.preventDefault();
      this.tap();
    });
    this.tapBtn.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat) this.tap();
      }
    });
    this.tapReadoutEl = el('span', 'bcp-tap-readout');
    this.tapSaveBtn = btn('Use as track BPM', 'bcp-btn bcp-tempo-panel-btn');
    this.tapSaveBtn.addEventListener('click', () => {
      const track = this.currentTrack();
      const tapped = tappedBpm(this.tapTimes);
      // Taps follow the audio as heard, at the current playback rate.
      if (track && tapped) this.tempoAnalyzer?.setBpm(track, tapped / this.playbackRate);
      this.resetTaps();
    });
    const tapRow = tempoRow('Tap', this.tapBtn, this.tapReadoutEl, this.tapSaveBtn);

    this.keepBpmBtn = btn('Keep this BPM', 'bcp-btn bcp-tempo-panel-btn bcp-keep-bpm-btn');
    this.keepBpmBtn.setAttribute('aria-pressed', 'false');
    this.keepBpmBtn.addEventListener('click', () => this.toggleKeepBpm());
    this.keepBpmNoteEl = el('span', 'bcp-tempo-note-inline');
    const keepRow = tempoRow('Next tracks', this.keepBpmBtn, this.keepBpmNoteEl);

    panel.append(header, trackRow, this.tempoNoteEl, playingRow, tapRow, keepRow);
    return panel;
  }

  private toggleTempoPanel(visible = !this.tempoPanelVisible) {
    this.tempoPanelVisible = visible;
    this.tempoPanel.classList.toggle('bcp-visible', visible);
    this.bpmBtn.classList.toggle('bcp-toggle-on', visible);
    this.bpmBtn.setAttribute('aria-expanded', String(visible));
    if (!visible) this.resetTaps();
    const track = this.currentTrack();
    if (visible && track) this.tempoAnalyzer?.analyse(track);
    this.renderTempo();
  }

  // Shows or hides the BPM controls as "Detect track BPMs" is turned on or off.
  private syncTempoVisibility() {
    const shown = !!this.tempoAnalyzer?.isEnabled;
    if (shown === this.tempoShown) return;
    this.tempoShown = shown;
    this.bpmBtn.hidden = !shown;
    if (!shown) {
      this.keptBpm = null;
      if (this.tempoPanelVisible) this.toggleTempoPanel(false);
    }
    this.updateQueueEl();
    this.renderTempo();
  }

  private currentTempo(): TrackTempo | null {
    const track = this.currentTrack();
    return track && this.tempoAnalyzer ? this.tempoAnalyzer.get(track) : null;
  }

  // Sets the playback rate, widening the slider's range when it doesn't reach.
  private setPlaybackRate(rate: number) {
    const widest = TEMPO_RANGES[TEMPO_RANGES.length - 1]!;
    const clamped = Math.max(widest.min, Math.min(widest.max, rate));
    const current = TEMPO_RANGES[this.tempoRangeIndex]!;
    if (clamped < current.min || clamped > current.max) {
      this.tempoRangeIndex = TEMPO_RANGES.findIndex((r) => clamped >= r.min && clamped <= r.max);
      chrome.storage.local.set({ tempoRangeIndex: this.tempoRangeIndex });
    }
    this.playbackRate = clamped;
    this.audio.playbackRate = clamped;
    this.updateTempoUI();
  }

  // With "Keep this BPM" on, moving the slider sets the BPM to keep.
  private onTempoChangedByUser() {
    if (this.keptBpm === null) return;
    const bpm = this.currentTempo()?.bpm;
    if (bpm) this.keptBpm = effectiveBpm(bpm, this.playbackRate);
  }

  private toggleKeepBpm() {
    const bpm = this.currentTempo()?.bpm;
    if (this.keptBpm !== null || !bpm) {
      this.keptBpm = null;
    } else {
      this.keptBpm = effectiveBpm(bpm, this.playbackRate);
      this.keptBpmAppliedTo = this.currentTrack();
    }
    this.renderTempo();
  }

  // Plays the current track at the kept BPM, once its BPM is known.
  private applyKeepBpm() {
    if (this.keptBpm === null) return;
    const track = this.currentTrack();
    if (!track || track === this.keptBpmAppliedTo) return;
    const bpm = this.tempoAnalyzer?.get(track).bpm;
    if (!bpm) return;
    this.keptBpmAppliedTo = track;
    this.setPlaybackRate(rateToMatchBpm(bpm, this.keptBpm));
  }

  private scaleTrackBpm(factor: number) {
    const track = this.currentTrack();
    const bpm = this.currentTempo()?.bpm;
    if (!track || !bpm) return;
    this.tempoAnalyzer?.setBpm(track, bpm * factor);
    // Keep playing at the same speed; only the number was off.
    if (this.keptBpm !== null) this.keptBpm = effectiveBpm(bpm * factor, this.playbackRate);
  }

  private tap() {
    const track = this.currentTrack();
    if (!track) return;
    if (track !== this.tapTrack) this.tapTimes = [];
    this.tapTrack = track;
    this.tapTimes = addTap(this.tapTimes, performance.now());
    this.renderTempo();
  }

  private resetTaps() {
    this.tapTimes = [];
    this.tapTrack = null;
  }

  // Analyzer updates come in bursts while a playlist is being detected.
  private scheduleTempoRender() {
    if (this.tempoRenderScheduled) return;
    this.tempoRenderScheduled = true;
    setTimeout(() => {
      this.tempoRenderScheduled = false;
      this.syncTempoVisibility();
      this.applyKeepBpm();
      this.renderTempo();
      for (const [track, bpmEl] of this.queueBpmEls) this.renderQueueBpm(track, bpmEl);
    }, 0);
  }

  private renderQueueBpm(track: PlaylistTrack, bpmEl: HTMLElement) {
    const tempo = this.tempoAnalyzer?.get(track);
    if (!tempo) return;
    if (tempo.bpm !== null) {
      const rough = tempo.source === 'detected' && tempo.confidence < LOW_CONFIDENCE;
      bpmEl.textContent = `${rough ? '~' : ''}${formatBpm(tempo.bpm)}`;
      setTooltip(bpmEl, `${formatBpm(tempo.bpm)} BPM${rough ? ' (rough guess)' : ''}${tempo.source === 'manual' ? ' (set by you)' : ''}`);
    } else if (tempo.status === 'queued' || tempo.status === 'analyzing') {
      bpmEl.textContent = '…';
      setTooltip(bpmEl, 'Detecting BPM');
    } else {
      bpmEl.textContent = '';
      delete bpmEl.dataset.tooltip;
      bpmEl.removeAttribute('aria-description');
    }
  }

  private renderTempo() {
    const analyzer = this.tempoAnalyzer;
    if (!analyzer || !this.bpmBtn || !this.tempoShown) return;
    const track = this.currentTrack();
    const tempo = track ? analyzer.get(track) : null;
    const bpm = tempo?.bpm ?? null;
    const detecting = tempo?.status === 'queued' || tempo?.status === 'analyzing';
    const rough = !!tempo && tempo.source === 'detected' && tempo.confidence < LOW_CONFIDENCE;
    const playingBpm = bpm !== null ? effectiveBpm(bpm, this.playbackRate) : null;

    // The readout next to the slider: the BPM as heard.
    if (playingBpm !== null) {
      this.bpmBtn.textContent = `${rough ? '~' : ''}${formatBpm(playingBpm)} BPM`;
      const keep = this.keptBpm !== null ? `, keeping ${formatBpm(this.keptBpm)} BPM` : '';
      setTooltip(this.bpmBtn, `Track ${formatBpm(bpm!)} BPM, playing at ${formatBpm(playingBpm)} BPM${keep}`);
    } else {
      this.bpmBtn.textContent = detecting ? '… BPM' : 'BPM';
      setTooltip(this.bpmBtn, detecting ? 'Detecting BPM' : 'BPM and tempo tools');
    }
    this.bpmBtn.classList.toggle('bcp-bpm-kept', this.keptBpm !== null);

    if (!this.tempoPanelVisible) return;

    this.tempoPanelTrackEl.textContent = track ? track.trackTitle || '(untitled)' : 'No track';

    setInputValue(this.trackBpmInput, bpm !== null ? formatBpm(bpm) : '');
    this.trackBpmInput.disabled = !track;
    this.halveBpmBtn.disabled = bpm === null;
    this.doubleBpmBtn.disabled = bpm === null;
    this.detectBpmBtn.disabled = !track || detecting || track.unplayable;
    this.detectBpmBtn.textContent = bpm !== null ? 'Detect again' : 'Detect';

    this.tempoNoteEl.textContent = tempoNote(tempo);

    setInputValue(this.playingBpmInput, playingBpm !== null ? formatBpm(playingBpm) : '');
    this.playingBpmInput.disabled = bpm === null;
    const percent = (this.playbackRate - 1) * 100;
    this.playingPercentEl.textContent = `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`;

    const tapped = tappedBpm(this.tapTimes);
    if (tapped !== null) {
      this.tapReadoutEl.textContent = `${formatBpm(tapped)} BPM (${this.tapTimes.length} taps)`;
    } else {
      this.tapReadoutEl.textContent = this.tapTimes.length === 1 ? 'Keep tapping…' : '';
    }
    // A few taps are too rough to save.
    this.tapSaveBtn.hidden = tapped === null || this.tapTimes.length < 4;

    const keeping = this.keptBpm !== null;
    this.keepBpmBtn.classList.toggle('bcp-toggle-on', keeping);
    this.keepBpmBtn.setAttribute('aria-pressed', String(keeping));
    this.keepBpmBtn.disabled = !keeping && bpm === null;
    this.keepBpmNoteEl.textContent = keeping
      ? `Each track plays at ${formatBpm(this.keptBpm!)} BPM (or half/double)`
      : bpm === null ? 'Needs the track’s BPM' : '';
  }

  private updateTempoUI() {
    const range = TEMPO_RANGES[this.tempoRangeIndex]!;
    this.tempoSlider.min = String(range.min);
    this.tempoSlider.max = String(range.max);
    this.tempoSlider.value = String(this.playbackRate);
    const pct = (this.playbackRate - 1) * 100;
    const sign = pct >= 0 ? '+' : '';
    this.tempoResetBtn.textContent = `${sign}${pct.toFixed(1)}%`;
    this.tempoRangeBtn.textContent = range.label;
    this.tempoMTBtn.classList.toggle('bcp-toggle-on', this.preservesPitch);
    this.renderTempo();
  }

  private setSeekPercent(percent: number) {
    this.seekBar.value = String(percent);
    updateRangeFill(this.seekBar);
    if (!this.seeking && this.waveformCanvas) {
      this.waveformProgress = Math.max(0, Math.min(1, percent / 100));
      if (!this.waveformCanvas.hidden) this.drawWaveform();
    }
  }

  // Moves playback to `fraction` of the track, from the seek bar or waveform.
  private commitSeek(fraction: number) {
    // Nothing is loaded to seek in (e.g. a cued track waiting for a fresh
    // link), so the bar goes back to where playback is.
    if (!isFinite(this.audio.duration)) {
      this.syncSeekToAudio();
      return;
    }
    this.audio.currentTime = fraction * this.audio.duration;
    this.setSeekPercent(fraction * 100);
    if (this.activeId === 'currentpage') {
      this.onSeek?.(fraction);
    }
  }

  // Shows where playback is, e.g. after a drag that didn't end in a seek.
  private syncSeekToAudio() {
    const duration = this.audio.duration;
    const fraction = isFinite(duration) && duration > 0 ? this.audio.currentTime / duration : 0;
    this.currentTimeEl.textContent = fmtTime(this.audio.currentTime || 0);
    this.setSeekPercent(fraction * 100);
  }

  // --- Waveform ---------------------------------------------------------------

  private buildWaveformCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.className = 'bcp-waveform';
    canvas.hidden = true;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'slider');
    canvas.setAttribute('aria-label', 'Seek');
    canvas.setAttribute('aria-valuemin', '0');
    canvas.setAttribute('aria-valuemax', '100');

    const fractionAt = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0;
    };
    // Dragging shows where the track will be, and seeks once let go.
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      canvas.focus();
      canvas.setPointerCapture(event.pointerId);
      this.seeking = true;
      this.previewWaveformSeek(fractionAt(event));
    });
    canvas.addEventListener('pointermove', (event) => {
      this.waveformHover = fractionAt(event);
      if (this.seeking && canvas.hasPointerCapture(event.pointerId)) this.previewWaveformSeek(fractionAt(event));
      else this.drawWaveform();
    });
    canvas.addEventListener('pointerup', (event) => {
      if (!this.seeking || !canvas.hasPointerCapture(event.pointerId)) return;
      canvas.releasePointerCapture(event.pointerId);
      this.seeking = false;
      this.commitSeek(fractionAt(event));
    });
    // A drag that ends any other way (cancelled, or the waveform hidden for
    // the next track mid-drag) seeks nowhere, and must not leave the bar
    // waiting for a release that never comes. After a release this finds
    // seeking already over.
    canvas.addEventListener('lostpointercapture', () => {
      if (!this.seeking) return;
      this.seeking = false;
      this.syncSeekToAudio();
    });
    canvas.addEventListener('pointerleave', () => {
      this.waveformHover = null;
      this.drawWaveform();
    });
    canvas.addEventListener('keydown', (event) => {
      const duration = this.audio.duration;
      if (!isFinite(duration) || duration <= 0) return;
      const step = event.key === 'ArrowRight' ? 5 : event.key === 'ArrowLeft' ? -5 : 0;
      if (step === 0) return;
      event.preventDefault();
      this.commitSeek(Math.max(0, Math.min(1, (this.audio.currentTime + step) / duration)));
    });
    // Redrawn at the new width when the bar is resized.
    new ResizeObserver(() => this.drawWaveform()).observe(canvas);
    return canvas;
  }

  // Read from the stylesheet once, and again after dark mode changes them,
  // rather than on every redraw.
  private waveformColors(): { playedColor: string; hoverColor: string; futureColor: string } {
    if (!this.cachedWaveformColors) {
      const style = getComputedStyle(this.waveformCanvas);
      this.cachedWaveformColors = {
        playedColor: style.getPropertyValue('--bcp-waveform-played').trim() || '#1da0c3',
        hoverColor: style.getPropertyValue('--bcp-waveform-hover').trim() || '#8fd0e1',
        futureColor: style.getPropertyValue('--bcp-waveform-future').trim() || '#c4c4c4',
      };
    }
    return this.cachedWaveformColors;
  }

  private previewWaveformSeek(fraction: number) {
    this.waveformProgress = fraction;
    this.seekBar.value = String(fraction * 100);
    updateRangeFill(this.seekBar);
    if (isFinite(this.audio.duration)) this.currentTimeEl.textContent = fmtTime(fraction * this.audio.duration);
    this.drawWaveform();
  }

  private scheduleWaveformRender() {
    if (this.waveformRenderScheduled) return;
    this.waveformRenderScheduled = true;
    requestAnimationFrame(() => {
      this.waveformRenderScheduled = false;
      this.renderWaveform();
    });
  }

  // Shows the waveform once it has loaded, and the seek bar with a loading
  // spinner until then.
  private renderWaveform() {
    if (!this.waveformCanvas) return;
    const loader = this.waveformLoader;
    const track = this.currentTrack();
    const enabled = !!loader?.isEnabled;
    const state = enabled && track ? loader!.get(track) : null;
    const ready = state?.status === 'ready';
    this.progressEl.classList.toggle('bcp-waveform-on', enabled);
    this.waveformCanvas.hidden = !ready;
    this.seekBar.hidden = ready;
    this.waveformLoadingEl.hidden = state?.status !== 'loading';
    if (ready) this.drawWaveform();
  }

  private drawWaveform() {
    const canvas = this.waveformCanvas;
    if (canvas.hidden) return;
    const track = this.currentTrack();
    const waveform = track ? this.waveformLoader?.get(track).waveform : null;
    if (!waveform) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const { playedColor, hoverColor, futureColor } = this.waveformColors();

    const duration = isFinite(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : (track?.durationSec ?? 0);
    const barWidth = 2;
    const step = 3;
    const barCount = Math.floor(width / step);
    const bars = waveformBars(waveform, duration, barCount);
    const middle = height / 2;
    const progressX = this.waveformProgress * width;
    const hoverX = this.waveformHover === null ? null : this.waveformHover * width;
    for (let i = 0; i < barCount; i++) {
      const x = i * step;
      // At least a sliver, so silence (and audio past a long mix's download) still shows.
      const barHeight = Math.max(1, bars[i]! * height);
      const centre = x + barWidth / 2;
      if (centre <= progressX) context.fillStyle = playedColor;
      else if (hoverX !== null && centre <= hoverX) context.fillStyle = hoverColor;
      else context.fillStyle = futureColor;
      context.fillRect(x, middle - barHeight / 2, barWidth, barHeight);
    }
    canvas.setAttribute('aria-valuenow', String(Math.round(this.waveformProgress * 100)));
    canvas.setAttribute('aria-valuetext', this.currentTimeEl.textContent ?? '');
  }



}

// Elements the space bar already does something in: typing, pressing a
// button, ticking a box. Those keep it.
const SPACE_BAR_ROLES = new Set(['button', 'checkbox', 'switch', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'tab', 'textbox', 'combobox', 'listbox', 'searchbox', 'spinbutton']);

function usesSpaceBar(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, button, summary, [contenteditable]:not([contenteditable="false"])')) return true;
  if (target.closest('audio[controls], video[controls]')) return true;
  const role = target.closest('[role]')?.getAttribute('role');
  return role !== undefined && role !== null && SPACE_BAR_ROLES.has(role);
}

// Runs of consecutive tracks from the same release, as lists of track indices.
function releaseBlocks(tracks: PlaylistTrack[]): number[][] {
  const blocks: number[][] = [];
  let previousRelease: string | null = null;
  tracks.forEach((track, i) => {
    const release = normalizeUrl(track.releaseUrl);
    if (release === previousRelease) blocks[blocks.length - 1]!.push(i);
    else blocks.push([i]);
    previousRelease = release;
  });
  return blocks;
}

// Track indices in the order they play: as listed, or with the releases
// reversed while each release still plays from its first track.
function playOrder(state: Pick<PlaylistState, 'tracks' | 'reversed'>): number[] {
  if (!state.reversed) return state.tracks.map((_, i) => i);
  return releaseBlocks(state.tracks).reverse().flat();
}

// The first playable track in play order, or the first track when none is.
function firstPlayable(state: Pick<PlaylistState, 'tracks' | 'reversed'>): number {
  const order = playOrder(state);
  return order.find((i) => !state.tracks[i]!.unplayable) ?? order[0] ?? 0;
}

function bpmInput(label: string): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'bcp-bpm-input';
  input.min = '1';
  input.max = '999';
  input.step = '0.1';
  input.inputMode = 'decimal';
  input.setAttribute('aria-label', label);
  return input;
}

// Leaves a field alone while it is being typed in.
function setInputValue(input: HTMLInputElement, value: string) {
  if (document.activeElement === input) return;
  input.value = value;
}

function unit(): HTMLElement {
  const span = el('span', 'bcp-tempo-unit');
  span.textContent = 'BPM';
  return span;
}

function tempoRow(label: string, ...children: HTMLElement[]): HTMLElement {
  const row = el('div', 'bcp-tempo-row');
  const labelEl = el('span', 'bcp-tempo-row-label');
  labelEl.textContent = label;
  row.append(labelEl, ...children);
  return row;
}

function tempoNote(tempo: TrackTempo | null): string {
  if (!tempo) return '';
  if (tempo.status === 'analyzing') return 'Detecting the BPM…';
  if (tempo.status === 'queued') return 'Waiting to detect the BPM…';
  if (tempo.bpm !== null) {
    if (tempo.source === 'manual') return 'Set by you.';
    if (tempo.confidence < LOW_CONFIDENCE) return 'A rough guess: check it with ÷2 / ×2, or tap along.';
    return 'Detected from the audio.';
  }
  if (tempo.status === 'failed') return 'No steady beat found. Type or tap the BPM instead.';
  if (tempo.status === 'error') return 'Couldn’t download the audio. It is tried again when the track next plays.';
  if (tempo.status === 'unavailable') return 'This track can’t be streamed, so it can’t be analysed.';
  if (tempo.status === 'no-permission') return 'Not allowed to read Bandcamp’s audio: turn “Detect track BPMs” off and on in the extension popup.';
  return '';
}

function injectStyles() {
  if (document.getElementById('bcp-styles')) return;
  const style = document.createElement('style');
  style.id = 'bcp-styles';
  style.textContent = PLAYER_CSS;
  document.head.appendChild(style);
}

function el(tag: string, className?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}

function btn(text: string, className: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.className = className;
  return b;
}

function unloadAudio(audio: HTMLAudioElement) {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
}

// Zero-padded like Bandcamp's own player: 00:01 / 07:51.
function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
}

// Lets the stylesheet colour a range input's track up to its thumb.
function updateRangeFill(input: HTMLInputElement) {
  const min = parseFloat(input.min) || 0;
  const max = parseFloat(input.max) || 100;
  const fraction = (parseFloat(input.value) - min) / (max - min);
  input.style.setProperty('--bcp-fill', `${Math.max(0, Math.min(1, fraction)) * 100}%`);
}

// 24x24 Material Design icon paths.
const ICON_PATHS = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
  previous: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
  next: 'M16 6h2v12h-2zM6 18l8.5-6L6 6z',
  queue: 'M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z',
  reverse: 'M16 17.01V10h-2v7.01h-3L15 21l4-3.99h-3zM9 3 5 6.99h3V14h2V6.99h3L9 3z',
} as const;

// Gives a player control its tooltip (see setupTooltips), and screen readers the
// same text as its description.
function setTooltip(element: HTMLElement, text: string): void {
  element.dataset.tooltip = text;
  element.setAttribute('aria-description', text);
}

function icon(name: keyof typeof ICON_PATHS): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('bcp-icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICON_PATHS[name]);
  svg.appendChild(path);
  return svg;
}

