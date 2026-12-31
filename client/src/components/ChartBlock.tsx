import { useId, useState } from 'react';
import { validateChartJson } from '../charts/chartSchema.ts';
import { niceNumberScale } from '../charts/scale.ts';
import { MarkdownCodeBlock } from './MarkdownCodeBlock.tsx';

const WIDTH = 360;
const HEIGHT = 220;
const PLOT_LEFT = 48;
const PLOT_RIGHT = 8;
const PLOT_TOP = 16;
const PLOT_BOTTOM = 164;
const SERIES_COLORS = [
  'var(--chart-series-1)',
  'var(--chart-series-2)',
  'var(--chart-series-3)',
  'var(--chart-series-4)',
] as const;

function formatNumber(value: number): string {
  const magnitude = Math.abs(value);
  const notation =
    magnitude >= 1e15 ? 'scientific' : magnitude >= 1e6 ? 'compact' : 'standard';
  return new Intl.NumberFormat('en', {
    maximumSignificantDigits: 4,
    notation,
  }).format(value);
}

function truncateLabel(label: string, maxCharacters: number): string {
  const characters = [...label];
  if (characters.length <= maxCharacters) return label;
  if (maxCharacters === 1) return '…';
  return `${characters.slice(0, maxCharacters - 1).join('')}…`;
}

function yPosition(value: number, min: number, max: number): number {
  const magnitude = Math.max(Math.abs(min), Math.abs(max), Math.abs(value));
  const minUnits = min / magnitude;
  const maxUnits = max / magnitude;
  const valueUnits = value / magnitude;
  const ratio = (valueUnits - minUnits) / (maxUnits - minUnits);
  return PLOT_BOTTOM - ratio * (PLOT_BOTTOM - PLOT_TOP);
}

export function ChartBlock({
  json,
  streaming = false,
}: {
  json: string;
  streaming?: boolean;
}) {
  const generatedId = useId();
  const id = `chart-${generatedId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [showData, setShowData] = useState(false);

  if (streaming) {
    return (
      <div
        role="status"
        aria-label="Chart loading"
        className="my-5 h-[220px] w-full animate-pulse rounded-card bg-field"
      />
    );
  }

  const result = validateChartJson(json);
  if (!result.success) {
    return (
      <div className="my-5">
        <MarkdownCodeBlock>
          <code>{json}</code>
        </MarkdownCodeBlock>
        <p role="note" className="text-sm text-muted">
          Chart not shown: {result.error}
        </p>
      </div>
    );
  }

  const chart = result.data;
  if (chart.type !== 'bar') {
    return (
      <div className="my-5">
        <MarkdownCodeBlock>
          <code>{json}</code>
        </MarkdownCodeBlock>
        <p role="note" className="text-sm text-muted">
          This chart type is not available yet.
        </p>
      </div>
    );
  }

  const values = chart.series.flatMap((series) => series.values);
  const scale = niceNumberScale(values, true);
  const baseline = yPosition(0, scale.min, scale.max);
  const plotWidth = WIDTH - PLOT_LEFT - PLOT_RIGHT;
  const bandWidth = plotWidth / chart.labels.length;
  const groupWidth = bandWidth * 0.76;
  const barWidth = groupWidth / chart.series.length;
  const labelStride = Math.max(1, Math.ceil(24 / bandWidth));
  const maxLabelCharacters = Math.max(1, Math.floor((bandWidth * labelStride - 6) / 6));

  return (
    <figure className="my-5 min-w-0 max-w-full">
      <figcaption className="mb-2 font-semibold">{chart.title}</figcaption>
      <svg
        role="img"
        aria-label={`Bar chart: ${chart.title}`}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block h-auto max-h-[360px] w-full"
      >
        <defs>
          {chart.series.map((_, seriesIndex) => {
            const patternId = `${id}-series-${seriesIndex}`;
            return (
              <pattern
                key={seriesIndex}
                id={patternId}
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
              >
                <rect width="8" height="8" fill={SERIES_COLORS[seriesIndex]} />
                {seriesIndex === 0 && (
                  <path
                    d="M-2 8 8-2M2 10 10 2"
                    fill="none"
                    stroke="var(--surface)"
                    strokeWidth="1.5"
                  />
                )}
                {seriesIndex === 1 && (
                  <path
                    d="M0 2h8M0 6h8"
                    fill="none"
                    stroke="var(--surface)"
                    strokeWidth="1.5"
                  />
                )}
                {seriesIndex === 2 && (
                  <circle cx="2" cy="2" r="1.25" fill="var(--surface)" />
                )}
                {seriesIndex === 3 && (
                  <path
                    d="M-2 2 2-2M0 8 8 0M6 10 10 6M-2 6 2 10M0 0 8 8M6-2 10 2"
                    fill="none"
                    stroke="var(--surface)"
                    strokeWidth="1.25"
                  />
                )}
              </pattern>
            );
          })}
        </defs>

        {scale.ticks.map((tick) => {
          const y = yPosition(tick, scale.min, scale.max);
          return (
            <g key={`${tick}`}>
              <line
                x1={PLOT_LEFT}
                x2={WIDTH - PLOT_RIGHT}
                y1={y}
                y2={y}
                stroke="var(--hover)"
                strokeWidth={tick === 0 ? 1.5 : 1}
              />
              <text
                x={PLOT_LEFT - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="9"
                fill="var(--muted)"
              >
                {formatNumber(tick)}
              </text>
            </g>
          );
        })}

        {chart.labels.map((label, labelIndex) => {
          const center = PLOT_LEFT + labelIndex * bandWidth + bandWidth / 2;
          const finalLabel = chart.labels.length - 1;
          const finalLabelHasRoom =
            finalLabel === 0 || finalLabel % labelStride >= labelStride - 1;
          const visible =
            labelIndex % labelStride === 0 ||
            (labelIndex === finalLabel && finalLabelHasRoom);
          return (
            <g key={`${labelIndex}-${label}`}>
              {chart.series.map((series, seriesIndex) => {
                const value = series.values[labelIndex]!;
                const valueY = yPosition(value, scale.min, scale.max);
                const x = center - groupWidth / 2 + seriesIndex * barWidth;
                const y = Math.min(baseline, valueY);
                return (
                  <rect
                    key={seriesIndex}
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.abs(valueY - baseline)}
                    fill={`url(#${id}-series-${seriesIndex})`}
                    stroke={SERIES_COLORS[seriesIndex]}
                    strokeWidth="0.5"
                    data-testid="chart-bar"
                    aria-label={`${series.name}, ${label}: ${value}`}
                  >
                    <title>
                      {series.name}, {label}: {value}
                    </title>
                  </rect>
                );
              })}
              {visible && (
                <text
                  x={center}
                  y={PLOT_BOTTOM + 17}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--muted)"
                  data-testid="chart-label"
                >
                  {truncateLabel(label, maxLabelCharacters)}
                  <title>{label}</title>
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Chart series">
        {chart.series.map((series, index) => (
          <li key={index} className="flex items-center gap-1.5">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
              <rect
                x="1"
                y="1"
                width="12"
                height="12"
                fill={`url(#${id}-series-${index})`}
                stroke={SERIES_COLORS[index]}
              />
            </svg>
            <span>{series.name}</span>
          </li>
        ))}
      </ul>

      <button
        type="button"
        aria-expanded={showData}
        aria-controls={`${id}-table`}
        onClick={() => setShowData((shown) => !shown)}
        className="mt-2 rounded px-3 py-1 text-sm text-accent hover:bg-hover"
      >
        {showData ? 'Hide data' : 'Show data'}
      </button>
      {showData && (
        <div id={`${id}-table`} className="mt-2 max-w-full overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">{chart.title} data</caption>
            <thead>
              <tr>
                <th scope="col" className="border-b border-hover px-2 py-1">
                  Label
                </th>
                {chart.series.map((series, seriesIndex) => (
                  <th key={seriesIndex} scope="col" className="border-b border-hover px-2 py-1">
                    {series.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.labels.map((label, labelIndex) => (
                <tr key={`${labelIndex}-${label}`}>
                  <th scope="row" className="border-b border-hover px-2 py-1 font-normal">
                    {label}
                  </th>
                  {chart.series.map((series, seriesIndex) => (
                    <td key={seriesIndex} className="border-b border-hover px-2 py-1">
                      {series.values[labelIndex]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}
