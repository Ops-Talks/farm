import { afterEach, describe, expect, it } from 'vitest';
import { trace } from '@opentelemetry/api';
import { WebTracerProvider } from '@opentelemetry/sdk-trace-web';

// This test intentionally does NOT mock the OpenTelemetry API or SDK. It
// exercises the real module graph to catch duplicate/incompatible
// `@opentelemetry/api` copies, which silently turn application tracers into
// non-recording ProxyTracers.
describe('OpenTelemetry browser runtime', () => {
  let provider: WebTracerProvider | undefined;

  afterEach(async () => {
    trace.disable();
    await provider?.shutdown();
    provider = undefined;
  });

  it('records spans through the registered WebTracerProvider', () => {
    provider = new WebTracerProvider();
    provider.register();

    const tracer = trace.getTracer('otel-runtime-test');
    const span = tracer.startSpan('runtime-span');
    try {
      expect(span.isRecording()).toBe(true);
    } finally {
      span.end();
    }
  });
});
