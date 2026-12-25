import { persona } from './persona.prompt.yml';
import summary from './summary.prompt.md';

const personaPrompt = persona.render({
  context: 'Design review',
  participants: [{ name: 'Ada' }, { name: 'Lin' }],
});
const personaOutput = persona.outputSchema.parse({
  summary: 'Focus on clean layering and zero-wrapper types.',
  role: 'architect',
  actionCount: 2,
  nextStep: null,
});

const summaryPrompt = summary.render({ topic: 'Follow-up' });
const summaryOutput = summary.outputSchema.parse({
  headline: 'Approved the structured output schema.',
  sentiment: 'positive',
  actionCount: 2,
  decisions: ['Ship JSON Schema output', 'Support Standard Schema v1'],
});

console.log(personaPrompt);
console.log(persona.outputSchema.jsonSchema.type);
console.log(`${personaOutput.summary} (${personaOutput.role}, ${personaOutput.actionCount} actions)`);

console.log(summaryPrompt);
console.log(summary.outputSchema.jsonSchema.type);
console.log(`${summaryOutput.headline} (${summaryOutput.sentiment}, ${summaryOutput.actionCount} actions)`);
