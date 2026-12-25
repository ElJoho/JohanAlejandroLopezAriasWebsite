// What the skill map shows, apart from its texts, which are in each page.
// Positions are [x, y] in SVG units: first in the wide map, then in the narrow one.

export const SIZES = [[765, 720], [360, 725]];

// The drawings are centred on (100, 92). Strokes with class "hot" are orange.
export const AREAS = {
  automation: {
    at: [[370, 618], [270, 620]],
    art: `<path d="M22 44h52v96H22ZM74 44h34v96H74ZM108 44h34v96h-34ZM142 44h36v96h-36ZM32 56h32v22H32ZM14 34h172M14 150h172"/><path class="hot" d="M84 58h14M84 70h14M84 82h14M118 58h14M118 70h14M118 82h14M152 58h16M152 70h16"/><path d="M34 124h.1M46 124h.1M58 124h.1M82 124h18M116 124h18M151 124h18"/>`,
  },
  robotics: {
    at: [[290, 150], [270, 355]],
    art: `<g transform="translate(100 92) scale(1.4) translate(-109 -108)"><path d="M58 149v-9h56v9ZM68 140v-7h36v7"/><g transform="translate(86 126) rotate(-24)"><g><rect x="-7.5" y="-49.5" width="15" height="57" rx="7.5"/><circle r="3"/><g transform="translate(0 -42) rotate(78)"><g><rect x="-6.5" y="-52.5" width="13" height="59" rx="6.5"/><circle r="3"/><g transform="translate(0 -46) rotate(84)"><g><rect x="-6.0" y="-26.0" width="12" height="32" rx="6.0"/><circle r="3"/><path d="M-9-28H9M-9-28v-15l4-4M9-28v-15l-4-4"/></g></g></g></g></g></g><path class="hot" d="M136 149v-18h18v18ZM136 131l6-5h18l-6 5M160 126v18l-6 5"/></g>`,
  },
  design: {
    at: [[590, 150], [250, 75]],
    art: `<path d="M36 149v-7h128v7ZM48 142V42h104v100M56 142V50h88v92"/><circle cx="100" cy="25" r="15"/><circle cx="100" cy="25" r="5"/><path d="M100 40v2M115 25q12 22-8 47" class="thin"/><path d="M56 78h88M56 84h88M62 137h76"/><g><path class="solid" d="M88 70h24v22H88Z"/><path d="M95 92l5 8 5-8"/><circle cx="100" cy="81" r="6"/></g><path class="hot" d="M76 137 70 123l18 3h30l12-6q1 12-7 17ZM92 126v-14h18v14M89 112h24M96 112v-6h6v6"/>`,
  },
  electronics: {
    at: [[570, 415], [110, 220]],
    art: `<path d="M58 50h84v84H58Z"/><path class="hot" d="M80 72h40v40H80Z"/><path d="M74 50V32M91 50V32M109 50V32M126 50V32M74 152v-18M91 152v-18M109 152v-18M126 152v-18M58 66H40M58 83H40M58 101H40M58 118H40M160 66h-18M160 83h-18M160 101h-18M160 118h-18"/>`,
  },
  software: {
    at: [[225, 402], [110, 520]],
    art: `<path d="M24 28h152q6 0 6 6v104q0 6-6 6H24q-6 0-6-6V34q0-6 6-6ZM18 54h164M32 41h.1M44 41h.1M56 41h.1"/><path class="hot" d="M78 78 54 99l24 21M122 78l24 21-24 21M110 72 90 126"/>`,
  },
};

// A tool used in two areas joins them
export const TOOLS = {
  "s7-1200": { at: [[505, 598], [285, 545]], areas: ["automation"] },
  "tia-portal": { at: [[505, 672], [332, 592]], areas: ["automation"] },
  compactlogix: { at: [[205, 612], [312, 706]], areas: ["automation"] },
  scada: { at: [[222, 692], [210, 706]], areas: ["automation"] },
  modbus: { at: [[438, 540], [172, 662]], areas: ["automation"] },
  mqtt: { at: [[285, 520], [195, 535]], areas: ["automation", "software"] },
  "ros-2": { at: [[120, 115], [165, 352]], areas: ["robotics"] },
  "moveit-2": { at: [[178, 48], [165, 392]], areas: ["robotics"] },
  opencv: { at: [[300, 36], [330, 430]], areas: ["robotics"] },
  robotstudio: { at: [[408, 72], [320, 285]], areas: ["robotics"] },
  python: { at: [[172, 262], [158, 434]], areas: ["robotics", "software"] },
  cpp: { at: [[262, 285], [222, 455]], areas: ["robotics", "software"] },
  linux: { at: [[345, 318], [265, 492]], areas: ["robotics", "software"] },
  "raspberry-pi": { at: [[425, 270], [240, 250]], areas: ["robotics", "electronics"] },
  "3d-printing": { at: [[548, 290], [212, 172]], areas: ["design", "electronics"] },
  inventor: { at: [[498, 48], [130, 42]], areas: ["design"] },
  autocad: { at: [[615, 34], [320, 24]], areas: ["design"] },
  freecad: { at: [[708, 80], [332, 92]], areas: ["design"] },
  blender: { at: [[716, 188], [328, 150]], areas: ["design"] },
  cnc: { at: [[694, 280], [150, 100]], areas: ["design"] },
  soldering: { at: [[712, 385], [42, 150]], areas: ["electronics"] },
  "board-repair": { at: [[600, 555], [76, 302]], areas: ["electronics"] },
  "power-supply": { at: [[690, 510], [196, 322]], areas: ["electronics"] },
  javascript: { at: [[72, 300], [62, 442]], areas: ["software"] },
  "html-css": { at: [[60, 388], [37, 496]], areas: ["software"] },
  git: { at: [[66, 468], [192, 586]], areas: ["software"] },
  "oracle-cloud": { at: [[98, 548], [44, 606]], areas: ["software"] },
  excel: { at: [[382, 405], [142, 618]], areas: ["software"] },
  "power-bi": { at: [[398, 480], [88, 648]], areas: ["software"] },
};

// Shown one after the other until the visitor touches the map
export const TOUR = ["robotics", "python", "design", "3d-printing", "automation", "mqtt", "software"];
