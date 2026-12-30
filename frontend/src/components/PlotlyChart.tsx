import { lazy, Suspense } from 'react';

const ChartRenderer = lazy(() => import('./ChartRenderer').then(module => ({ default: module.PlotlyChart })));

export function PlotlyChart(props: {spec: unknown; height?: number}) {
  return <Suspense fallback={<p role="status" className="text-neutral-400 p-6">Loading chart…</p>}>
    <ChartRenderer {...props}/>
  </Suspense>;
}
