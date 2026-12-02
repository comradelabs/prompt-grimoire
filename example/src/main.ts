import { entry as persona } from './persona.prompt.yml';

const prompt = persona.render({
  context: 'Design review',
  participants: [{ name: 'Ada' }, { name: 'Lin' }],
});

console.log(prompt);
