export const lcb = {
  name: 'LCB Fertilizers',
  website: 'lcbfertilizers.com',
  presets: {
    infographic: {
      label: 'Educational infographic',
      style: 'flat', ratio: '1:1', duration: 15,
      brief: 'Create a visual guide to choosing the right crop nutrition product. Cover the crop, growing stage, and the product label.',
      direction: 'Write 3 or 4 scannable panels. Use a short takeaway as the title. Give each panel a distinct heading and one useful short caption that makes sense without narration.'
    },
    explainer: {
      label: 'Product explainer video',
      style: 'flat', ratio: '16:9', duration: 30,
      brief: 'Introduce Navyakosh and help farmers decide what to check before choosing a product for their crop.',
      direction: 'Start with a practical question, explain the product with concrete examples, and finish with a clear next step. Give the visuals close-ups and wide shots that support the narration.'
    },
    reel: {
      label: 'Mascot-led vertical explainer',
      style: 'ugc', ratio: '9:16', duration: 15,
      brief: 'Make a short farmer-facing reel about one thing to check before buying fertilizer for a crop.',
      direction: 'Open with a question or observable problem in the first spoken phrase. Build 3 or 4 connected beats with a practical reveal and a short next step. Give each scene a headline of up to five words and two or three unique overlay labels of up to three words each. The labels appear on cards as the mascot speaks. Use short spoken lines connected by cause and effect.'
    }
  }
};

export function lcbContext(preset) {
  return [
    'Create content for LCB Fertilizers and its Indian farming or gardening audience. Navyakosh is an LCB product range. LCB also offers crop advisory.',
    preset.direction,
    'Use only claims and figures supported by evidence in the brief. Do not invent results, testimonials, approvals, prices, application rates, or directions. For product use, refer viewers to the label or LCB team. Final next step: visit lcbfertilizers.com.'
  ].join(' ');
}

export const usesKineticMascot = story => story.ratio==='9:16'&&
  (story.lcbPreset==='reel'||(story.style==='ugc'&&story.kineticMascot===true));
