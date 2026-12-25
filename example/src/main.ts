import { persona } from './persona.prompt.yml';
import summary from './summary.prompt.md';

const prompt = persona.render({
  context: 'Design review',
  participants: [{ name: 'Ada' }, { name: 'Lin' }],
});

console.log(prompt);
console.log(summary.render({ topic: 'Follow-up' }));
