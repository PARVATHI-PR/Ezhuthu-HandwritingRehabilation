// References currently enabled for assessment are deliberately narrow. The
// point geometry is normalized app geometry; the listed source supports the
// component order/direction, not an official handwriting font.
const englishSource = 'https://education.nsw.gov.au/content/dam/main-education/en/home/teaching-and-learning/curriculum/literacy-and-numeracy/teaching-and-learning-resources/effective-reading/phonics/Handwriting-a-guide-for-parents.pdf';
const tamilSource = 'https://suganthinadar.wordpress.com/wp-content/uploads/2013/06/handwriting-practicetamilconsonants.pdf';

const character = (id, glyph, language, source, components, relatedCharacters = [], aspectRatio = 1) => ({
  id, character: glyph, language, source, validationStatus: 'reference-described',
  mappingConfidence: 'movement-reference', relatedCharacters, components, aspectRatio, strokeCount: components.length,
});
const component = (id, label, points, direction, weight = 1) => ({ id, label, points, direction, weight });

export const STROKE_TEMPLATES = {
  A: character('latin-uppercase-a', 'A', 'English', englishSource, [
    component('left-diagonal', 'Left diagonal', [[1, 0], [0, 1]], 'top-right-to-bottom-left'),
    component('right-diagonal', 'Right diagonal', [[0, 0], [1, 1]], 'top-left-to-bottom-right'),
    component('horizontal-line', 'Horizontal connecting line', [[0, .5], [1, .5]], 'left-to-right', .9),
  ], ['T'], .72),
  T: character('latin-uppercase-t', 'T', 'English', englishSource, [
    component('vertical-down', 'Vertical line', [[.5, 0], [.5, 1]], 'top-to-bottom'),
    component('horizontal-line', 'Horizontal line', [[0, .5], [1, .5]], 'left-to-right'),
  ], ['உ']),
  '\u0b89': character('tamil-u', '\u0b89', 'Tamil', tamilSource, [
    component('vertical-down', 'Left vertical line', [[.5, 0], [.5, 1]], 'top-to-bottom'),
    component('horizontal-line', 'Bottom horizontal line', [[0, .5], [1, .5]], 'left-to-right'),
    component('vertical-up', 'Right vertical line', [[.5, 1], [.5, 0]], 'bottom-to-top'),
  ], ['T'], 1.05),
  'stroke:right-diagonal': character('isolated-right-diagonal', '\u2198', 'English', 'app-isolated-component', [
    component('right-diagonal', 'Right diagonal movement', [[0, 0], [1, 1]], 'top-left-to-bottom-right'),
  ]),
  'stroke:left-diagonal': character('isolated-left-diagonal', '\u2199', 'English', 'app-isolated-component', [
    component('left-diagonal', 'Left diagonal movement', [[1, 0], [0, 1]], 'top-right-to-bottom-left'),
  ]),
  'stroke:horizontal-line': character('isolated-horizontal-line', '\u2192', 'English', 'app-isolated-component', [
    component('horizontal-line', 'Horizontal movement', [[0, 0], [1, 0]], 'left-to-right'),
  ]),
  'stroke:vertical-down': character('isolated-vertical-down', '\u2193', 'English', 'app-isolated-component', [
    component('vertical-down', 'Downward vertical movement', [[0, 0], [0, 1]], 'top-to-bottom'),
  ]),
};

// These are movement-level relations supported by the component descriptions
// above. No diagonal, curve, loop, or hook cross-script relation is asserted.
export const BILINGUAL_MOVEMENT_MAP = {
  'horizontal-line': [
    { from: 'T', to: '\u0b89', fromLanguage: 'English', toLanguage: 'Tamil', confidence: 'movement-reference', validationStatus: 'reference-described' },
    { from: 'A', to: '\u0b89', fromLanguage: 'English', toLanguage: 'Tamil', confidence: 'movement-reference', validationStatus: 'reference-described' },
  ],
  'vertical-down': [
    { from: 'T', to: '\u0b89', fromLanguage: 'English', toLanguage: 'Tamil', confidence: 'movement-reference', validationStatus: 'reference-described' },
  ],
  'left-diagonal': [], 'right-diagonal': [], 'vertical-up': [],
  curve: [], circle: [], loop: [], hook: [], joining: [],
};

export function getRelatedValidatedCharacter(componentId, sourceTarget, sourceLanguage) {
  const relationships = BILINGUAL_MOVEMENT_MAP[componentId] || [];
  const relation = relationships.find((item) => item.validationStatus === 'reference-described' &&
    ((item.from === sourceTarget && item.fromLanguage === sourceLanguage) ||
     (item.to === sourceTarget && item.toLanguage === sourceLanguage)));
  if (!relation) return null;
  const target = relation.from === sourceTarget ? relation.to : relation.from;
  const language = relation.from === sourceTarget ? relation.toLanguage : relation.fromLanguage;
  return { ...relation, target, language };
}
