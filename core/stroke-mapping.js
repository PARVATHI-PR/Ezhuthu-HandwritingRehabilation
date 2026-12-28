// References currently enabled for assessment are deliberately structured. The
// point geometry is normalized app geometry; the listed sources support the
// component order/direction, not an official handwriting font.
const englishSource =
  'https://education.nsw.gov.au/content/dam/main-education/en/home/teaching-and-learning/curriculum/literacy-and-numeracy/teaching-and-learning-resources/effective-reading/phonics/Handwriting-a-guide-for-parents.pdf';
const tamilSource =
  'https://suganthinadar.wordpress.com/wp-content/uploads/2013/06/handwriting-practicetamilconsonants.pdf';

const character = (
  id,
  glyph,
  language,
  source,
  components,
  relatedCharacters = [],
  aspectRatio = 1,
  stage = 'alphabets',
  label = null
) => ({
  id,
  label: label || (stage === 'alphabets' ? language : id.replaceAll('-', ' ')),
  character: glyph,
  language,
  source,
  stage,
  validationStatus: 'reference-described',
  mappingConfidence: 'movement-reference',
  relatedCharacters,
  components,
  aspectRatio,
  strokeCount: components.length,
});

const component = (id, label, points, direction, weight = 1) => ({
  id,
  label,
  points,
  direction,
  weight,
});

export const STROKE_TEMPLATES = {
  // ---- Alphabets (English) ----
  A: character(
    'latin-uppercase-a',
    'A',
    'English',
    englishSource,
    [
      component('left-diagonal', 'Left diagonal', [[0.5, 0], [0, 1]], 'top-to-bottom-left'),
      component('right-diagonal', 'Right diagonal', [[0.5, 0], [1, 1]], 'top-to-bottom-right'),
      component('horizontal-line', 'Horizontal connecting line', [[0.2, 0.62], [0.8, 0.62]], 'left-to-right', 0.9),
    ],
    ['T', 'V', 'L'],
    0.76,
    'alphabets'
  ),
  T: character(
    'latin-uppercase-t',
    'T',
    'English',
    englishSource,
    [
      component('horizontal-line', 'Top horizontal line', [[0, 0], [1, 0]], 'left-to-right'),
      component('vertical-down', 'Center vertical line', [[0.5, 0], [0.5, 1]], 'top-to-bottom'),
    ],
    ['\u0b89', 'L', 'H'],
    0.85,
    'alphabets'
  ),
  L: character(
    'latin-uppercase-l',
    'L',
    'English',
    englishSource,
    [
      component('vertical-down', 'Vertical stem', [[0, 0], [0, 1]], 'top-to-bottom'),
      component('horizontal-line', 'Bottom horizontal line', [[0, 1], [1, 1]], 'left-to-right'),
    ],
    ['T', 'H', 'E'],
    0.72,
    'alphabets'
  ),
  V: character(
    'latin-uppercase-v',
    'V',
    'English',
    englishSource,
    [
      component('right-diagonal', 'Down-right diagonal', [[0, 0], [0.5, 1]], 'top-left-to-bottom-center'),
      component('left-diagonal', 'Up-right diagonal', [[0.5, 1], [1, 0]], 'bottom-center-to-top-right'),
    ],
    ['A', 'H'],
    0.8,
    'alphabets'
  ),
  H: character(
    'latin-uppercase-h',
    'H',
    'English',
    englishSource,
    [
      component('vertical-down', 'Left vertical line', [[0, 0], [0, 1]], 'top-to-bottom'),
      component('vertical-down-right', 'Right vertical line', [[1, 0], [1, 1]], 'top-to-bottom'),
      component('horizontal-line', 'Middle crossbar', [[0, 0.5], [1, 0.5]], 'left-to-right', 0.9),
    ],
    ['E', 'L', 'A'],
    0.78,
    'alphabets'
  ),
  E: character(
    'latin-uppercase-e',
    'E',
    'English',
    englishSource,
    [
      component('vertical-down', 'Left vertical spine', [[0, 0], [0, 1]], 'top-to-bottom'),
      component('horizontal-top', 'Top horizontal bar', [[0, 0], [1, 0]], 'left-to-right'),
      component('horizontal-mid', 'Middle horizontal bar', [[0, 0.5], [0.85, 0.5]], 'left-to-right', 0.9),
      component('horizontal-bottom', 'Bottom horizontal bar', [[0, 1], [1, 1]], 'left-to-right'),
    ],
    ['H', 'L'],
    0.72,
    'alphabets'
  ),

  // ---- Alphabets (Tamil) ----
  '\u0b89': character(
    'tamil-u',
    '\u0b89',
    'Tamil',
    tamilSource,
    [
      component(
        'top-loop',
        'Top-left loop',
        [
          [0.15, 0.35],
          [0.04, 0.31],
          [0.0, 0.17],
          [0.08, 0.04],
          [0.21, 0.03],
          [0.31, 0.14],
          [0.29, 0.31],
          [0.16, 0.36],
        ],
        'clockwise-loop'
      ),
      component(
        'right-arch-curve',
        'Curved right arch to bottom-left',
        [
          [0.26, 0.06],
          [0.45, 0.0],
          [0.63, 0.11],
          [0.68, 0.33],
          [0.6, 0.58],
          [0.4, 0.78],
          [0.15, 0.92],
          [0.0, 1.0],
        ],
        'arch-right-then-down-left'
      ),
      component(
        'horizontal-line',
        'Bottom horizontal line',
        [
          [0.0, 1.0],
          [0.5, 1.0],
          [1.0, 1.0],
        ],
        'left-to-right'
      ),
    ],
    ['\u0b9f', '\u0baa', 'T'],
    1.2,
    'alphabets',
    'Tamil'
  ),
  '\u0b9f': character(
    'tamil-ta',
    '\u0b9f',
    'Tamil',
    tamilSource,
    [
      component('vertical-down', 'Left vertical stroke', [[0, 0], [0, 1]], 'top-to-bottom'),
      component('horizontal-line', 'Bottom horizontal stroke', [[0, 1], [1, 1]], 'left-to-right'),
    ],
    ['\u0baa', '\u0b89'],
    0.9,
    'alphabets'
  ),
  '\u0baa': character(
    'tamil-pa',
    '\u0baa',
    'Tamil',
    tamilSource,
    [
      component('vertical-down', 'Left vertical stroke', [[0, 0], [0, 1]], 'top-to-bottom'),
      component('horizontal-line', 'Bottom horizontal stroke', [[0, 1], [1, 1]], 'left-to-right'),
      component('vertical-up', 'Right upward stroke', [[1, 1], [1, 0]], 'bottom-to-top'),
    ],
    ['\u0b89', '\u0b9f'],
    1.0,
    'alphabets'
  ),

  // ---- Stage 1: Simple Strokes ----
  'stroke:horizontal-line': character(
    'isolated-horizontal-line',
    '\u2192',
    'English',
    'app-isolated-component',
    [component('horizontal-line', 'Horizontal line', [[0, 0], [1, 0]], 'left-to-right')],
    ['stroke:vertical-down'],
    1,
    'simple_strokes'
  ),
  'stroke:vertical-down': character(
    'isolated-vertical-down',
    '\u2193',
    'English',
    'app-isolated-component',
    [component('vertical-down', 'Downward vertical line', [[0, 0], [0, 1]], 'top-to-bottom')],
    ['stroke:left-diagonal'],
    1,
    'simple_strokes'
  ),
  'stroke:left-diagonal': character(
    'isolated-left-diagonal',
    '\u2199',
    'English',
    'app-isolated-component',
    [component('left-diagonal', 'Left diagonal stroke', [[1, 0], [0, 1]], 'top-right-to-bottom-left')],
    ['stroke:right-diagonal'],
    1,
    'simple_strokes'
  ),
  'stroke:right-diagonal': character(
    'isolated-right-diagonal',
    '\u2198',
    'English',
    'app-isolated-component',
    [component('right-diagonal', 'Right diagonal stroke', [[0, 0], [1, 1]], 'top-left-to-bottom-right')],
    ['stroke:horizontal-line'],
    1,
    'simple_strokes'
  ),

  // ---- Stage 2: Complex Strokes ----
  'complex:square': character(
    'complex-square',
    '\u25a1',
    'English',
    'app-isolated-component',
    [
      component('square-top', 'Top horizontal edge', [[0, 0], [1, 0]], 'left-to-right'),
      component('square-right', 'Right vertical edge', [[1, 0], [1, 1]], 'top-to-bottom'),
      component('square-bottom', 'Bottom horizontal edge', [[1, 1], [0, 1]], 'right-to-left'),
      component('square-left', 'Left vertical edge', [[0, 1], [0, 0]], 'bottom-to-top'),
    ],
    ['complex:corner', 'complex:zigzag'],
    1,
    'complex_strokes'
  ),
  'complex:corner': character(
    'complex-corner',
    '\u221f',
    'English',
    'app-isolated-component',
    [
      component('vertical-down', 'Downward vertical stroke', [[0, 0], [0, 1]], 'top-to-bottom'),
      component('horizontal-line', 'Bottom horizontal stroke', [[0, 1], [1, 1]], 'left-to-right'),
    ],
    ['complex:cross', 'complex:square'],
    1,
    'complex_strokes'
  ),
  'complex:cross': character(
    'complex-cross',
    '+',
    'English',
    'app-isolated-component',
    [
      component('vertical-down', 'Vertical center stroke', [[0.5, 0], [0.5, 1]], 'top-to-bottom'),
      component('horizontal-line', 'Horizontal center stroke', [[0, 0.5], [1, 0.5]], 'left-to-right'),
    ],
    ['complex:zigzag', 'complex:square'],
    1,
    'complex_strokes'
  ),
  'complex:zigzag': character(
    'complex-zigzag',
    '\u2227',
    'English',
    'app-isolated-component',
    [
      component('zigzag-up', 'Upward diagonal stroke', [[0, 1], [0.5, 0]], 'bottom-left-to-peak'),
      component('zigzag-down', 'Downward diagonal stroke', [[0.5, 0], [1, 1]], 'peak-to-bottom-right'),
    ],
    ['complex:square', 'complex:corner'],
    1,
    'complex_strokes'
  ),
};

export const SIMPLE_STROKE_TARGETS = [
  'stroke:horizontal-line',
  'stroke:vertical-down',
  'stroke:left-diagonal',
  'stroke:right-diagonal',
];

export const COMPLEX_STROKE_TARGETS = [
  'complex:corner',
  'complex:cross',
  'complex:zigzag',
  'complex:square',
];

export const ALPHABET_TARGETS = {
  English: ['A', 'T', 'L', 'V', 'H', 'E'],
  Tamil: ['\u0b89', '\u0b9f', '\u0baa'],
};

export const BILINGUAL_MOVEMENT_MAP = {
  'horizontal-line': [
    {
      from: 'T',
      to: '\u0b89',
      fromLanguage: 'English',
      toLanguage: 'Tamil',
      confidence: 'movement-reference',
      validationStatus: 'reference-described',
    },
    {
      from: 'A',
      to: '\u0b89',
      fromLanguage: 'English',
      toLanguage: 'Tamil',
      confidence: 'movement-reference',
      validationStatus: 'reference-described',
    },
  ],
  'vertical-down': [
    {
      from: 'T',
      to: '\u0b89',
      fromLanguage: 'English',
      toLanguage: 'Tamil',
      confidence: 'movement-reference',
      validationStatus: 'reference-described',
    },
  ],
  'left-diagonal': [],
  'right-diagonal': [],
  'vertical-up': [],
  curve: [],
  circle: [],
  loop: [],
  hook: [],
  joining: [],
};

export function getRelatedValidatedCharacter(componentId, sourceTarget, sourceLanguage) {
  const relationships = BILINGUAL_MOVEMENT_MAP[componentId] || [];
  const relation = relationships.find(
    (item) =>
      item.validationStatus === 'reference-described' &&
      ((item.from === sourceTarget && item.fromLanguage === sourceLanguage) ||
        (item.to === sourceTarget && item.toLanguage === sourceLanguage))
  );
  if (!relation) return null;
  const target = relation.from === sourceTarget ? relation.to : relation.from;
  const language = relation.from === sourceTarget ? relation.toLanguage : relation.fromLanguage;
  return { ...relation, target, language };
}

export function getStageForTarget(target) {
  if (!target) return 'alphabets';
  if (STROKE_TEMPLATES[target]?.stage) return STROKE_TEMPLATES[target].stage;
  if (target.startsWith('stroke:')) return 'simple_strokes';
  if (target.startsWith('complex:')) return 'complex_strokes';
  return 'alphabets';
}

export function mapWeakComponentToSimpleStroke(componentId) {
  if (!componentId) return SIMPLE_STROKE_TARGETS[0];
  const direct = `stroke:${componentId}`;
  if (STROKE_TEMPLATES[direct]) return direct;
  if (/horizontal|top|mid|bottom/i.test(componentId)) return 'stroke:horizontal-line';
  if (/vertical|left|right-edge/i.test(componentId)) return 'stroke:vertical-down';
  if (/left-diag|zigzag-up/i.test(componentId)) return 'stroke:left-diagonal';
  if (/right-diag|zigzag-down/i.test(componentId)) return 'stroke:right-diagonal';
  return SIMPLE_STROKE_TARGETS[0];
}
