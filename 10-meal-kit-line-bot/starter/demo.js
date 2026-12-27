// Prints the scores of the bots, so that you can compare ideas: npm run demo
import { planBoxes, runPlannedShift, runShift } from './src/bot.js';
import { Line } from './src/line.js';
import { buildPlantedBench, buildRandomLine } from './src/seeded.js';

function report(name, build, seeds, countBoxes) {
  try {
    const scores = Array.from({ length: seeds }, (_, i) => countBoxes(build({ seed: i + 1 })));
    const average = scores.reduce((sum, boxes) => sum + boxes) / seeds;
    console.log(`  ${name}: average ${average.toFixed(1)}, worst ${Math.min(...scores)}`);
    console.log(`    ${scores.join(' ')}`);
  } catch (error) {
    console.log(`  ${name}: ${error.message}`);
  }
}

console.log('Boxes packed on random lines with refills, seeds 1 to 20:');
report('runShift', buildRandomLine, 20, (options) => runShift(new Line(options)));
report('runPlannedShift', buildRandomLine, 20, (options) => runPlannedShift(new Line(options)));

console.log('Boxes planned on planted benches, seeds 1 to 24 (a perfect plan has 40):');
report('planBoxes', buildPlantedBench, 24, ({ lanes, target }) => planBoxes(lanes, target).length);
