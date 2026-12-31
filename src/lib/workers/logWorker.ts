import { analyzeLogText } from "../tools/logAnalyzer";

self.onmessage = (event: MessageEvent<{ id: number; text: string }>) => {
  const { id, text } = event.data;
  const result = analyzeLogText(text);
  self.postMessage({ id, result });
};
