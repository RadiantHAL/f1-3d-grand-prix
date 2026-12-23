import "./domStub";
import { formatConsoleReport } from "../src/testing/TrackTestReporter";
import { TrackValidationSystem } from "../src/testing/TrackValidationSystem";

const system = new TrackValidationSystem();
const report = system.validateAllTracks();
console.log(formatConsoleReport(report));

if (report.failedMaps > 0) {
  process.exit(1);
}
