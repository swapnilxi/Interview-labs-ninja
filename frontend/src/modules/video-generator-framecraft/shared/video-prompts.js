import {languages} from './story.js';

export const promptStyles = {
  mascot:{
    label:'Kinetic mascot', style:'ugc', presenter:'mascot',
    direction:'Use a flat 2D mascot with spring entrances, staggered perspective cards, short punch-in cuts, and an active-word pill. Give every scene a headline of up to five words and two or three card labels of up to three words.'
  },
  creator:{
    label:'Creator-style demo', style:'ugc', presenter:'',
    direction:'Start with a relatable problem. Show the action in close-up, then show the payoff. Use short conversational lines, candid imagery, and captions that make sense on mute.'
  },
  flat:{
    label:'Flat 2D explainer', style:'flat', presenter:'',
    direction:'Use simple flat illustrations. Show one action or cause and effect per scene. Pair each scene with a short takeaway and a concrete visual subject.'
  },
  infographic:{
    label:'Animated infographic', style:'dashboard', presenter:'',
    direction:'Use short headings, clear comparison panels, and step diagrams. Use a bar chart only when the brief supplies comparable values and units. Put the meaning of the data in the caption.'
  },
  whiteboard:{
    label:'Whiteboard walkthrough', style:'whiteboard', presenter:'',
    direction:'Reveal one sketch at a time. Draw the objects and connections in the order they are explained and keep labels short.'
  },
  kinetic:{
    label:'Kinetic typography', style:'kinetic', presenter:'',
    direction:'Break the message into short phrases. Animate one key phrase at a time. Vary scale and emphasis with the narration while leaving room to read.'
  }
};

export const promptTones = {
  practical:'Practical and direct',
  conversational:'Conversational',
  educational:'Clear and instructional',
  energetic:'Energetic',
  calm:'Calm and reassuring'
};

export const videoPromptTemplates = [
  {
    id:'lcb-mascot', title:'LCB mascot reel',
    description:'An animated crop-nutrition tip with a quick hook and a clear next step.',
    look:'mascot', project:'reel', ratio:'9:16', duration:'15', language:'hi-IN', tone:'practical',
    topic:'Show what to check on a fertilizer label before choosing a product for your crop. Cover crop, growth stage, and label directions.',
    audience:'Indian farmers comparing crop-nutrition products',
    cta:'Visit lcbfertilizers.com for product information or crop advisory.',
    notes:'Use LCB Fertilizers branding. Keep product claims tied to the label or approved evidence.'
  },
  {
    id:'product-demo', title:'Problem-to-payoff demo',
    description:'A creator-style reel built around one demonstration.',
    look:'creator', ratio:'9:16', duration:'15', language:'en-IN', tone:'conversational',
    topic:'Show how a simple cable clip keeps a phone charger within reach. Start with the cable falling, then show the clip holding it after unplugging.',
    audience:'People working at a desk',
    cta:'Try it with your phone charger.'
  },
  {
    id:'lcb-checklist', title:'LCB educational infographic',
    description:'A scannable checklist for understanding a fertilizer label.',
    look:'flat', project:'infographic', ratio:'1:1', duration:'15', language:'en-IN', tone:'educational',
    topic:'Create a three-panel guide to reading a fertilizer label. Cover product name, intended use, and directions.',
    audience:'Farmers and home gardeners',
    cta:'Check the label and contact the LCB team with product questions.'
  },
  {
    id:'how-it-works', title:'How it works',
    description:'A flat 2D explainer with one idea per scene.',
    look:'flat', ratio:'16:9', duration:'30', language:'en-IN', tone:'educational',
    topic:'Explain how drip irrigation delivers water to the root zone. Show the supply line, the emitter, and the water reaching the soil.',
    audience:'Home gardeners new to drip irrigation',
    cta:'Identify the plants you want to water before planning the layout.'
  },
  {
    id:'chart', title:'One comparison, one takeaway',
    description:'A dashboard explainer built around supplied figures.',
    look:'infographic', ratio:'1:1', duration:'15', language:'en-IN', tone:'practical',
    topic:'Explain a sample household water log. Garden A used 10 litres on Monday and Garden B used 15 litres on Monday. Compare only this one day and mark the figures as illustrative.',
    audience:'Gardeners learning to read a basic water log',
    cta:'Record your own watering amounts before drawing conclusions.'
  },
  {
    id:'quick-lesson', title:'Kinetic mini-lesson',
    description:'A concise lesson delivered through readable type.',
    look:'kinetic', ratio:'9:16', duration:'15', language:'en-IN', tone:'energetic',
    topic:'Teach a simple routine for remembering plant care. Show how to choose a task, give it a reminder, and record when it was done.',
    audience:'First-time houseplant owners',
    cta:'Set one reminder for one plant.'
  }
];

export function buildVideoPrompt({topic,audience,notes,cta,look,ratio,duration,language,tone}) {
  const beats = duration==='15' ? '3 or 4' : duration==='30' ? '5 or 6' : '7 or 8';
  return [
    `Create a ${duration}-second ${ratio} video in ${languages[language]} about the following subject.`,
    topic.trim(),
    audience?.trim()&&'Make it for '+audience.trim()+'.',
    'Keep the narration '+promptTones[tone].toLowerCase()+'.',
    promptStyles[look].direction,
    `Plan ${beats} connected scenes. Open on a specific hook, build to a useful payoff, and make the last scene a clear ending. Write short narration at roughly two words per second and give each scene a readable caption.`,
    cta?.trim()&&'End with this next step. '+cta.trim(),
    notes?.trim()&&'Use these details as source material. '+notes.trim(),
    'Keep facts grounded in the supplied context. Avoid unsupported numbers, quotes, endorsements, and results.'
  ].filter(Boolean).join('\n\n');
}
