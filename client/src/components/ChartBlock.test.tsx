import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChartBlock } from './ChartBlock.tsx';

function chartJson(
  labels: string[],
  values: number[],
  series = [{ name: 'Revenue', values }],
) {
  return JSON.stringify({ type: 'bar', title: 'Annual revenue', labels, series });
}

describe('ChartBlock', () => {
  it('renders grouped bars from a zero baseline and distinguishes series with patterns', () => {
    const json = chartJson(
      ['North', 'South'],
      [-10, 20],
      [
        { name: 'Actual', values: [-10, 20] },
        { name: 'Target', values: [5, 15] },
      ],
    );
    const { container } = render(<ChartBlock json={json} />);

    expect(screen.getByRole('img', { name: 'Bar chart: Annual revenue' })).toBeInTheDocument();
    expect(container.querySelectorAll('[data-testid="chart-bar"]')).toHaveLength(4);
    expect(container.querySelectorAll('pattern')).toHaveLength(2);

    const negativeBar = container.querySelector('[aria-label="Actual, North: -10"]');
    const positiveBar = container.querySelector('[aria-label="Actual, South: 20"]');
    expect(Number(negativeBar?.getAttribute('y'))).toBeGreaterThan(
      Number(positiveBar?.getAttribute('y')),
    );
  });

  it('shows exact values in the data table while keeping compact axis labels', () => {
    const { container } = render(
      <ChartBlock
        json={chartJson(['Fraction', 'Large'], [0.6000000000000001, 98765432])}
      />,
    );

    const button = screen.getByRole('button', { name: 'Show data' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);

    expect(screen.getByRole('table', { name: 'Annual revenue data' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '0.6000000000000001' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '98765432' })).toBeInTheDocument();
    expect(container.querySelector('svg[role="img"]')).toHaveClass('max-h-[360px]');
    expect(container.querySelector('svg[role="img"]')).toHaveTextContent('100M');
    expect(screen.getByRole('button', { name: 'Hide data' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('truncates long chart labels while retaining the full label in the table', () => {
    const longLabel = 'A very long category label that should not overlap';
    const { container } = render(<ChartBlock json={chartJson([longLabel], [5])} />);

    const chartLabel = container.querySelector('[data-testid="chart-label"]');
    expect(chartLabel?.firstChild?.textContent).not.toBe(longLabel);
    fireEvent.click(screen.getByRole('button', { name: 'Show data' }));
    expect(screen.getByRole('rowheader', { name: longLabel })).toBeInTheDocument();
  });

  it('renders all 50 categories within a 360-pixel SVG viewBox', () => {
    const labels = Array.from({ length: 50 }, (_, index) => `Category ${index + 1}`);
    const { container } = render(
      <ChartBlock json={chartJson(labels, labels.map((_, index) => index + 1))} />,
    );

    expect(container.querySelector('svg[role="img"]')).toHaveAttribute(
      'viewBox',
      '0 0 360 220',
    );
    expect(container.querySelectorAll('[data-testid="chart-bar"]')).toHaveLength(50);
  });

  it('creates unique SVG ids when multiple charts are rendered', () => {
    const json = chartJson(['A'], [1]);
    const { container } = render(
      <>
        <ChartBlock json={json} />
        <ChartBlock json={json} />
      </>,
    );
    const ids = Array.from(container.querySelectorAll('pattern')).map((pattern) =>
      pattern.getAttribute('id'),
    );

    expect(new Set(ids).size).toBe(2);
  });

  it('shows a placeholder while streaming without parsing incomplete JSON', () => {
    const { container } = render(<ChartBlock json="{" streaming />);

    expect(screen.getByRole('status', { name: 'Chart loading' })).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('keeps invalid chart data in a code block with a short note', () => {
    const { container } = render(<ChartBlock json='{"type":"bar"}' />);

    expect(screen.getByRole('note')).toHaveTextContent('Chart not shown:');
    expect(container.querySelector('pre code')).toHaveTextContent('{"type":"bar"}');
    expect(container.querySelector('svg[role="img"]')).not.toBeInTheDocument();
  });
});
