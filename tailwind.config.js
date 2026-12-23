module.exports = {
  darkMode:'class',
  content:{files:['./index.html','./home.js','./duo.js','./journal.js'],transform:{html:html=>html.replace(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g,'')}},
  theme:{extend:{colors:{obsidian:'#080c16',surface:'#111827',surface2:'#1a2335',line:'#243147',cobalt:'#2563eb',cobaltSoft:'#eff6ff',violetAcc:'#6d28d9'}}}
};
