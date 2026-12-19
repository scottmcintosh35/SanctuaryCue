"use strict";
/* --- Screen layouts (1.38): the 16 built-in templates. ---------------------------------------------------------------
   Original designs made only of shapes, colours and live bindings: no pictures, fonts or other assets from anyone
   else (the fonts named are Windows' own, with fallbacks). Each is read-only here; "Use" makes an editable copy in the
   library (slCreate). Coordinates are canvas pixels. --- */
const SL_SERIF = 'Georgia, "Times New Roman", serif', SL_SANS = '"Segoe UI", Arial, sans-serif';
// one element: type, position and size, style, binding, and anything else (outputs, name, opacity…)
const slE = (type, x, y, w, h, style = {}, bind = {}, more = {}) => ({type, x, y, w, h, style, bind, ...more});
const slTpl = (id, name, category, description, canvas, background, elements) =>
  slClean({id, builtin: true, name, category, description, canvas, background, safeArea: {x: 5, y: 5}, elements, created: '2026-12-19T00:00:00Z', modified: '2026-12-19T00:00:00Z'});
const SL_W = {color: '#ffffff', shadow: true};
const SL_TEMPLATES = [
  slTpl('t-classic-worship', 'Classic Worship', 'worship', 'Centred serif words over the live background, the reference below and alerts at the bottom.', {w: 1920, h: 1080}, {kind: 'live'}, [
    slE('lyrics', 160, 140, 1600, 760, {font: SL_SERIF, size: 96, minSize: 40, ...SL_W}),
    slE('scriptureRef', 460, 900, 1000, 70, {font: SL_SERIF, size: 44, minSize: 24, color: '#f2e6c9', italic: true}),
    slE('announcement', 0, 980, 1920, 100, {font: SL_SANS, size: 44, minSize: 24, color: '#ffffff', fill: '#000000', fillOpacity: 0.6}, {live: true, text: ''})]),
  slTpl('t-modern-worship', 'Modern Worship', 'worship', 'Bold upper-case words on a dark band, left aligned, with an accent line.', {w: 1920, h: 1080}, {kind: 'live'}, [
    slE('shape', 0, 520, 1920, 460, {shape: 'rect', fill: '#0b0f17', fillOpacity: 0.72}, {}, {name: 'Band', locked: true}),
    slE('shape', 140, 560, 12, 380, {shape: 'rect', fill: '#e0a43a'}, {}, {name: 'Accent line'}),
    slE('lyrics', 190, 560, 1590, 380, {font: SL_SANS, size: 84, minSize: 36, color: '#ffffff', bold: true, upper: true, align: 'left'}),
    slE('scriptureRef', 190, 960, 1000, 60, {font: SL_SANS, size: 36, minSize: 20, color: '#e0a43a', bold: true, upper: true, align: 'left'})]),
  slTpl('t-scripture-focus', 'Scripture Focus', 'scripture', 'Scripture on a quiet background: the reference above, the translation in the corner. Song words still show, smaller.', {w: 1920, h: 1080}, {kind: 'color', color: '#10141c'}, [
    slE('scriptureRef', 200, 150, 1520, 90, {font: SL_SANS, size: 52, minSize: 28, color: '#d9b26a', bold: true, upper: true, align: 'left'}),
    slE('shape', 200, 250, 160, 6, {shape: 'rect', fill: '#d9b26a'}, {}, {name: 'Rule'}),
    slE('scripture', 200, 290, 1520, 620, {font: SL_SERIF, size: 80, minSize: 34, color: '#f6efe1', align: 'left', valign: 'top', lineHeight: 1.35}),
    slE('scriptureVersion', 1320, 960, 400, 60, {font: SL_SANS, size: 34, minSize: 18, color: '#8c96a8', align: 'right'}),
    slE('lyrics', 200, 290, 1520, 620, {font: SL_SANS, size: 72, minSize: 30, color: '#ffffff'}, {only: 'songs'})]),
  slTpl('t-minimalist-worship', 'Minimalist Worship', 'worship', 'Plain words, generous space, nothing else.', {w: 1920, h: 1080}, {kind: 'color', color: '#000000'}, [
    slE('lyrics', 280, 260, 1360, 560, {font: SL_SANS, size: 72, minSize: 32, color: '#f1f1f1', lineHeight: 1.4})]),
  slTpl('t-livestream-lower-third', 'Livestream Lower Third', 'stream', 'The words in a band at the bottom for the stream, the lower third above it and the logo in the corner.', {w: 1920, h: 1080}, {kind: 'live'}, [
    slE('shape', 0, 850, 1920, 190, {shape: 'rect', fill: '#0c1018', fillOpacity: 0.86}, {}, {name: 'Band'}),
    slE('shape', 0, 850, 1920, 6, {shape: 'rect', fill: '#3a8fd9'}, {}, {name: 'Accent'}),
    slE('lyrics', 120, 866, 1680, 160, {font: SL_SANS, size: 54, minSize: 28, color: '#ffffff', bold: true}),
    slE('lowerThird', 80, 650, 1100, 170, {font: SL_SANS, size: 52, minSize: 24, color: '#ffffff', accent: '#3a8fd9'}),
    slE('logo', 1640, 50, 230, 120, {font: SL_SANS, size: 36, minSize: 16, color: '#ffffff', fit: 'contain'}, {}, {opacity: 0.85})]),
  slTpl('t-sermon-title', 'Sermon Title', 'worship', 'The item’s title large, the church’s name and logo beneath.', {w: 1920, h: 1080}, {kind: 'live'}, [
    slE('shape', 0, 330, 1920, 420, {shape: 'rect', fill: '#000000', fillOpacity: 0.45}, {}, {name: 'Shade'}),
    slE('text', 160, 360, 1600, 240, {font: SL_SERIF, size: 120, minSize: 48, ...SL_W, bold: true}, {text: '{item}'}, {name: 'Title'}),
    slE('text', 160, 610, 1600, 100, {font: SL_SANS, size: 48, minSize: 24, color: '#e6d3a3', upper: true}, {text: '{church}'}, {name: 'Church'}),
    slE('logo', 860, 820, 200, 160, {font: SL_SANS, size: 36, minSize: 16, color: '#ffffff', fit: 'contain'})]),
  slTpl('t-pastor-confidence', 'Pastor Confidence', 'stage', 'Sermon notes, a large timer, the clock, stage messages and the slides: for the preacher.', {w: 1920, h: 1080}, {kind: 'color', color: '#000000'}, [
    slE('clock', 30, 20, 420, 120, {font: SL_SANS, size: 80, minSize: 30, color: '#9fb3c8', align: 'left'}),
    slE('stageMessage', 470, 20, 820, 120, {font: SL_SANS, size: 56, minSize: 24, color: '#111111', fill: '#ffd24a', bold: true, radius: 12}),
    slE('countdown', 1310, 20, 580, 200, {font: SL_SANS, size: 150, minSize: 50, color: '#ffffff', bold: true, align: 'right'}, {mode: 'timer'}),
    slE('sermonNotes', 30, 160, 1220, 900, {font: SL_SANS, size: 52, minSize: 24, color: '#ffffff', align: 'left', valign: 'top'}),
    slE('lyrics', 1280, 240, 610, 440, {font: SL_SANS, size: 44, minSize: 20, color: '#ffffff'}),
    slE('nextSlide', 1280, 700, 610, 360, {font: SL_SANS, size: 34, minSize: 18, color: '#7fd6a1', align: 'left', valign: 'top'})]),
  slTpl('t-choir-monitor', 'Choir Monitor', 'stage', 'Very large words and the next slide for the choir. No private content.', {w: 1920, h: 1080}, {kind: 'color', color: '#000000'}, [
    slE('lyrics', 40, 30, 1840, 720, {font: SL_SANS, size: 120, minSize: 40, color: '#ffffff', bold: true}),
    slE('shape', 40, 770, 1840, 4, {shape: 'rect', fill: '#3d4552'}, {}, {name: 'Divider'}),
    slE('nextSlide', 40, 790, 1600, 270, {font: SL_SANS, size: 60, minSize: 24, color: '#ffcc66', align: 'left'}),
    slE('clock', 1650, 960, 250, 100, {font: SL_SANS, size: 50, minSize: 20, color: '#8a94a6', align: 'right'})]),
  slTpl('t-band-monitor', 'Band Monitor', 'stage', 'Chords above the words, key and tempo, stage messages and the next slide for the band.', {w: 1920, h: 1080}, {kind: 'color', color: '#000000'}, [
    slE('text', 30, 20, 560, 110, {font: SL_SANS, size: 56, minSize: 22, color: '#7fd6ff', bold: true, align: 'left'}, {text: '{info}'}, {name: 'Key and tempo'}),
    slE('stageMessage', 610, 20, 900, 110, {font: SL_SANS, size: 52, minSize: 22, color: '#111111', fill: '#ffd24a', bold: true, radius: 10}),
    slE('clock', 1530, 20, 360, 110, {font: SL_SANS, size: 60, minSize: 24, color: '#9fb3c8', align: 'right'}),
    slE('chords', 30, 150, 1860, 680, {font: SL_SANS, size: 76, minSize: 30, color: '#ffffff', align: 'left', valign: 'top'}),
    slE('nextSlide', 30, 850, 1860, 210, {font: SL_SANS, size: 50, minSize: 22, color: '#ffcc66', align: 'left'})]),
  slTpl('t-lobby-announcements', 'Lobby Announcements', 'rooms', 'Welcome text, alerts, a QR code, the clock and a ticker for the lobby or foyer.', {w: 1920, h: 1080}, {kind: 'live'}, [
    slE('shape', 80, 120, 1100, 760, {shape: 'rect', fill: '#0d1320', fillOpacity: 0.8, radius: 28}, {}, {name: 'Panel'}),
    slE('logo', 130, 160, 360, 160, {font: SL_SANS, size: 48, minSize: 20, color: '#ffffff', fit: 'contain', align: 'left'}),
    slE('announcement', 130, 360, 1000, 480, {font: SL_SANS, size: 72, minSize: 30, color: '#ffffff', align: 'left', valign: 'top'}, {live: true, text: 'Welcome!\nCoffee and tea are in the fellowship hall after the service.'}),
    slE('qr', 1400, 180, 380, 380, {color: '#000000', bgColor: '#ffffff', padding: 18, radius: 16}, {text: 'https://example.org/news'}),
    slE('text', 1340, 580, 500, 90, {font: SL_SANS, size: 38, minSize: 18, color: '#ffffff'}, {text: 'Scan for this week’s news'}, {name: 'QR caption'}),
    slE('clock', 1400, 740, 380, 120, {font: SL_SANS, size: 80, minSize: 30, color: '#ffffff'}),
    slE('ticker', 0, 990, 1920, 90, {font: SL_SANS, size: 46, minSize: 24, color: '#ffffff', fill: '#14325a', speed: 'medium'}, {live: true, text: 'Small groups start next week • Volunteers welcome at the welcome desk'})]),
  slTpl('t-nursery-display', 'Nursery Display', 'rooms', 'Parent pick-up alerts, large and clear, with the time; a friendly message when there is none.', {w: 1920, h: 1080}, {kind: 'color', color: '#1d3557'}, [
    slE('shape', 60, 60, 1800, 960, {shape: 'rect', fill: '#f1faee', fillOpacity: 0.08, radius: 48, border: 6, borderColor: '#a8dadc'}, {}, {name: 'Frame'}),
    slE('announcement', 160, 260, 1600, 520, {font: SL_SANS, size: 140, minSize: 50, color: '#ffffff', bold: true}, {live: true, text: 'Nursery'}),
    slE('clock', 1460, 880, 380, 110, {font: SL_SANS, size: 64, minSize: 24, color: '#a8dadc', align: 'right'})]),
  slTpl('t-pre-service-countdown', 'Pre-service Countdown', 'worship', 'A large countdown to the start time over the live background, with the logo and alerts.', {w: 1920, h: 1080}, {kind: 'live'}, [
    slE('logo', 760, 110, 400, 200, {font: SL_SANS, size: 56, minSize: 20, color: '#ffffff', fit: 'contain'}),
    slE('text', 360, 360, 1200, 110, {font: SL_SANS, size: 60, minSize: 24, color: '#ffffff', upper: true}, {text: 'Our service begins in'}, {name: 'Heading'}),
    slE('countdown', 460, 470, 1000, 300, {font: SL_SANS, size: 240, minSize: 80, color: '#ffffff', bold: true, shadow: true}, {mode: 'time', time: '10:30', endText: 'Welcome!'}),
    slE('announcement', 0, 960, 1920, 120, {font: SL_SANS, size: 46, minSize: 22, color: '#ffffff', fill: '#000000', fillOpacity: 0.55}, {live: true, text: ''})]),
  slTpl('t-side-by-side-camera', 'Side-by-Side Camera and Lyrics', 'camera', 'The Output’s camera on the left, the words on the right.', {w: 1920, h: 1080}, {kind: 'color', color: '#0b0d12'}, [
    slE('camera', 60, 236, 1080, 608, {fit: 'cover', radius: 16}, {cam: 'main'}),
    slE('lyrics', 1190, 160, 680, 760, {font: SL_SANS, size: 64, minSize: 26, color: '#ffffff', align: 'left'}),
    slE('scriptureRef', 1190, 940, 680, 70, {font: SL_SANS, size: 36, minSize: 18, color: '#9fb3c8', align: 'left'})]),
  slTpl('t-full-camera-overlay', 'Full Camera Overlay', 'camera', 'The camera fills the screen; the words sit on a shaded band at the bottom.', {w: 1920, h: 1080}, {kind: 'color', color: '#000000'}, [
    slE('camera', 0, 0, 1920, 1080, {fit: 'cover'}, {cam: 'main'}, {locked: true}),
    slE('shape', 0, 800, 1920, 280, {shape: 'rect', fill: '#000000', fillOpacity: 0.6}, {}, {name: 'Shade'}),
    slE('lyrics', 120, 820, 1680, 200, {font: SL_SANS, size: 60, minSize: 28, color: '#ffffff', bold: true, shadow: true}),
    slE('scriptureRef', 120, 1020, 1680, 50, {font: SL_SANS, size: 32, minSize: 18, color: '#d8d8d8'})]),
  slTpl('t-vertical-display', 'Vertical Display', 'shapes', 'For a portrait screen (1080 × 1920): logo, words, alerts and the time.', {w: 1080, h: 1920}, {kind: 'live'}, [
    slE('logo', 340, 90, 400, 220, {font: SL_SANS, size: 56, minSize: 20, color: '#ffffff', fit: 'contain'}),
    slE('lyrics', 80, 420, 920, 900, {font: SL_SANS, size: 80, minSize: 32, color: '#ffffff', shadow: true}),
    slE('announcement', 80, 1400, 920, 260, {font: SL_SANS, size: 56, minSize: 24, color: '#ffffff', fill: '#000000', fillOpacity: 0.5, radius: 20}, {live: true, text: ''}),
    slE('clock', 340, 1730, 400, 120, {font: SL_SANS, size: 70, minSize: 24, color: '#ffffff'})]),
  slTpl('t-ultra-wide-display', 'Ultra-Wide Display', 'shapes', 'For an ultra-wide wall (32:9, 3840 × 1080): the words in the middle, the logo and clock at the sides.', {w: 3840, h: 1080}, {kind: 'live'}, [
    slE('logo', 140, 400, 560, 280, {font: SL_SANS, size: 64, minSize: 24, color: '#ffffff', fit: 'contain'}),
    slE('lyrics', 820, 140, 2200, 760, {font: SL_SANS, size: 104, minSize: 40, color: '#ffffff', shadow: true}),
    slE('scriptureRef', 820, 920, 2200, 80, {font: SL_SANS, size: 46, minSize: 22, color: '#e6d3a3'}),
    slE('clock', 3140, 460, 560, 160, {font: SL_SANS, size: 96, minSize: 30, color: '#ffffff'})]),
];
const slTemplate = id => SL_TEMPLATES.find(t => t.id === id) || null;
