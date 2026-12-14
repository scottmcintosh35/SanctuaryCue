"use strict";
/* --- Brand kit --- */
const BRAND0 = {colors: ['#16413f', '#f3e9d2', '#d9b45a', '#0d2b2a', '#ffffff'], head: 'Georgia', body: 'Segoe UI', web: '', logoMediaId: ''};
const brand = () => { const b = db.settings.brand || {}; return {...BRAND0, ...b, colors: (b.colors && b.colors.length ? b.colors : BRAND0.colors).slice(0, 6)}; };
const churchName = () => (db.settings.churchName && db.settings.churchName !== 'Our Church' ? db.settings.churchName : 'Our Church');

/* --- Starter designs. Each is made from the brand kit, so they match the church's colours, fonts and name. --- */
const DS_W = 1920, DS_H = 1080;
let dsN = 0; const dsId = () => 'e' + Date.now().toString(36) + (dsN++).toString(36);
const T = (text, x, y, w, h, o = {}) => ({id: dsId(), t: 'text', text, x, y, w, h, rot: 0, op: 1, font: o.font || brand().body, size: 60, color: '#ffffff', bold: false, italic: false, upper: false,
  align: 'center', spacing: 0, lh: 1.15, shadow: false, ...o});
const S = (t, x, y, w, h, o = {}) => ({id: dsId(), t, x, y, w, h, rot: 0, op: 1, fill: '#ffffff', fill2: '', stroke: '', sw: 0, radius: 0, ...o});
const STARTERS = [
  {k: 'curves', name: 'Welcome · curves', make: B => ({bg: {kind: 'color', color: B.colors[0]}, els: [
    S('ellipse', 1340, -260, 900, 900, {fill: B.colors[3], op: .55}), S('ellipse', -300, 700, 760, 760, {fill: B.colors[3], op: .55}),
    S('cross', 925, 140, 70, 110, {fill: B.colors[2]}),
    T('Welcome', 260, 300, 1400, 240, {role: 'title', font: B.head, size: 200, color: B.colors[1], bold: true, upper: true, shadow: true}),
    T("We're glad you're here", 360, 540, 1200, 80, {role: 'sub', size: 52, color: B.colors[1], upper: true, spacing: 10}),
    S('rect', 760, 680, 400, 6, {fill: B.colors[2]}),
    T(churchName(), 360, 730, 1200, 70, {role: 'church', size: 40, color: B.colors[2], upper: true, spacing: 4})]})},
  {k: 'band', name: 'Bold band', make: B => ({bg: {kind: 'gradient', c1: B.colors[3], c2: B.colors[0], angle: 135}, els: [
    S('rect', 0, 330, 1920, 330, {fill: B.colors[2], op: .95}),
    T('Welcome', 160, 345, 1600, 300, {role: 'title', font: B.head, size: 210, color: B.colors[3], bold: true, upper: true}),
    T("We're glad you're here", 260, 720, 1400, 90, {role: 'sub', size: 58, color: B.colors[1]}),
    T(churchName(), 260, 900, 1400, 70, {role: 'church', size: 38, color: B.colors[2], upper: true, spacing: 6})]})},
  {k: 'light', name: 'Light & simple', make: B => ({bg: {kind: 'color', color: B.colors[1]}, els: [
    S('rect', 70, 70, 1780, 940, {fill: '', stroke: B.colors[0], sw: 5}),
    T('Welcome', 260, 330, 1400, 230, {role: 'title', font: B.head, size: 180, color: B.colors[0], italic: true}),
    T("We're glad you're here", 360, 570, 1200, 80, {role: 'sub', size: 54, color: B.colors[0], op: .85}),
    T(churchName(), 360, 860, 1200, 60, {role: 'church', size: 36, color: B.colors[2], upper: true, spacing: 6, bold: true})]})},
  {k: 'panel', name: 'Side panel', make: B => ({bg: {kind: 'gradient', c1: B.colors[0], c2: B.colors[2], angle: 120}, els: [
    S('rect', 0, 0, 880, 1080, {fill: B.colors[3], op: .9}),
    T('Welcome', 110, 330, 700, 220, {role: 'title', font: B.head, size: 150, color: B.colors[1], bold: true, align: 'left'}),
    T("We're glad you're here", 110, 560, 700, 140, {role: 'sub', size: 50, color: B.colors[1], align: 'left'}),
    S('rect', 115, 740, 140, 8, {fill: B.colors[2]}),
    T(churchName(), 110, 780, 700, 60, {role: 'church', size: 36, color: B.colors[2], align: 'left', upper: true, spacing: 4})]})},
  {k: 'qr', name: 'Announcement + QR code', make: B => ({bg: {kind: 'color', color: B.colors[0]}, els: [
    T('Connect with us', 120, 300, 1050, 200, {role: 'title', font: B.head, size: 120, color: B.colors[1], bold: true, align: 'left'}),
    T('Scan the code with your phone camera', 120, 520, 1050, 160, {role: 'sub', size: 52, color: B.colors[1], align: 'left', op: .9}),
    S('rect', 1240, 240, 560, 600, {fill: B.colors[1], radius: 30}),
    {id: dsId(), t: 'qr', data: B.web || '', x: 1290, y: 290, w: 460, h: 460, rot: 0, op: 1, dark: B.colors[3], light: B.colors[1]},
    T(B.web ? B.web.replace(/^https?:\/\//, '') : 'your-church.org', 1240, 760, 560, 60, {size: 32, color: B.colors[3]}),
    T(churchName(), 120, 900, 1050, 60, {role: 'church', size: 36, color: B.colors[2], align: 'left', upper: true, spacing: 4})]})},
  {k: 'blank', name: 'Blank', make: B => ({bg: {kind: 'color', color: B.colors[0]}, els: []})}
];
const SET_KINDS = [['welcome', 'Welcome', "We're glad you're here"], ['announce', 'Announcements', "What's happening"], ['scripture', 'Scripture', 'Hear the Word of God'],
  ['prayer', 'Prayer', 'Let us pray together'], ['offering', 'Offering', 'Thank you for your generosity'], ['invitation', 'Invitation', 'Come as you are'],
  ['closing', 'Closing', 'Go in peace'], ['lyrics', 'Lyrics background', '']];

