"use client";

import Link from "next/link";
import { useState } from "react";

import { barShare } from "@/components/Podium";
import { useHash } from "@/components/useHash";
import {
  cheaperModels, costOf, EXAMPLES, FIELDS, fits, formatBill, readAmount, type Cheaper, type Cost, type Field, type PricedModel, type Usage,
} from "@/lib/model-cost";
import { formatPrice, formatTokens, LABS, TASKS, taskLabel, type Task } from "@/lib/models";

type Typed = Record<Field["key"], string>;

const typed = (usage: Usage): Typed =>
  Object.fromEntries(FIELDS.map(({ key }) => [key, usage[key].toLocaleString("en-US")])) as Typed;

/** All the numbers, or null while any of them cannot be used. */
function readUsage(values: Typed): Usage | null {
  const amounts = FIELDS.map((field) => [field.key, readAmount(values[field.key], field)] as const);
  return amounts.some(([, amount]) => amount === null) ? null : (Object.fromEntries(amounts) as Usage);
}

function Amount({ field, value, onChange }: { field: Field; value: string; onChange: (value: string) => void }) {
  const { key, label, hint, min, max } = field;
  const wrong = readAmount(value, field) === null;
  return (
    <div>
      <label htmlFor={`cost-${key}`} className="text-[16px] font-semibold">{label}</label>
      <input
        id={`cost-${key}`} type="text" inputMode="numeric" autoComplete="off" className="field mt-1.5 tabular-nums max-lg:scroll-mb-24"
        value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={wrong} aria-describedby={`cost-${key}-hint`}
      />
      <p id={`cost-${key}-hint`} className={`mt-1.5 text-[14px] leading-5 ${wrong ? "font-semibold text-fg" : "text-muted"}`}>
        {wrong ? `Enter a whole number from ${min} to ${max.toLocaleString("en-US")}.` : hint}
      </p>
    </div>
  );
}

function Bill({ model, usage, cost }: { model: PricedModel; usage: Usage; cost: Cost }) {
  const parts = [
    { label: "Input", dollars: cost.fresh, note: `${formatPrice(model.priceInput)} per million tokens` },
    ...(usage.cached > 0
      ? [{ label: "Cached input", dollars: cost.cached, note: model.priceCached === null ? "No cached price listed, so full price" : `${formatPrice(model.priceCached)} per million tokens` }]
      : []),
    { label: "Output", dollars: cost.output, note: `${formatPrice(model.priceOutput)} per million tokens` },
  ];
  return (
    <>
      <output htmlFor={["cost-model", ...FIELDS.map(({ key }) => `cost-${key}`)].join(" ")} className="block">
        <span className="font-display block text-[48px] leading-none tabular-nums [overflow-wrap:anywhere] sm:text-[60px]">{formatBill(cost.month)}</span>
        <span className="mt-2 block text-[18px] text-muted">a month on {model.name}</span>
      </output>
      <dl className="mt-6 grid grid-cols-3 gap-4 border-y border-rule py-4">
        {([["A request", cost.request], ["A day", cost.day], ["A year", cost.year]] as const).map(([label, dollars]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[14px] text-muted">{label}</dt>
            <dd className="mt-0.5 text-[16px] font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-[18px]">{formatBill(dollars)}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-6 text-[18px] font-semibold">Where the money goes each month</h3>
      <ul data-topic="models" className="mt-3 space-y-4">
        {parts.map(({ label, dollars, note }) => (
          <li key={label}>
            <div className="flex items-baseline justify-between gap-4 text-[16px]">
              <p>{label}<span className="block text-[14px] text-muted">{note}</span></p>
              <p className="font-semibold tabular-nums">{formatBill(dollars)}</p>
            </div>
            <span aria-hidden="true" className="mt-2 block h-1.5 rounded-full bg-surface-2">
              <span className="block h-full w-[calc(var(--share)*100%)] rounded-full bg-[var(--p)]" style={barShare(dollars, cost.month)} />
            </span>
          </li>
        ))}
      </ul>
      {cost.saved > 0 && <p className="mt-4 text-[16px]">Caching takes {formatBill(cost.saved)} a month off this bill.</p>}
      <ul className="mt-5 space-y-2 text-[14px] leading-6 text-muted">
        {model.reasoning && <li>This model can think before it answers. You pay for that text too, so check the output count on a real request.</li>}
        {model.longPromptsCostMore && <li>The lab charges more for very long prompts. This uses its standard price.</li>}
      </ul>
    </>
  );
}

function CheaperList({ options, chosen, month, task, onChoose }: {
  options: Cheaper[]; chosen: PricedModel; month: number; task: Task; onChoose: (slug: string) => void;
}) {
  return (
    <section aria-labelledby="cheaper-title">
      <h2 id="cheaper-title" className="font-display text-[24px] sm:text-[30px]">Cheaper models for the same work</h2>
      {options.length === 0 ? (
        <p className="card mt-5 p-6 text-muted">
          {chosen.scores[task]
            ? `No cheaper model that can handle requests this size is rated as highly as ${chosen.name} for ${taskLabel(task).toLowerCase()}.`
            : `${chosen.name} is not rated for ${taskLabel(task).toLowerCase()}, so we cannot say which cheaper models are as good.`}
        </p>
      ) : (
        <>
          <p className="mb-5 mt-3 max-w-[58ch] text-[16px] leading-7 text-muted">
            Cheapest first. The bar shows each bill beside {chosen.name}&rsquo;s. A close rating does not prove a model suits your work, so try both on the same few tasks before you switch.
          </p>
          <ul data-topic="models" className="index">
            {options.map(({ model, score, cost, lower }) => (
              <li key={model.slug} style={barShare(cost.month, month)} className="grid gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                <div className="min-w-0">
                  <h3 className="text-[18px] font-semibold leading-6">
                    <Link href={`/models/${model.slug}`} className="-my-2.5 inline-block py-2.5 hover:text-accent hover:underline">{model.name}</Link>
                  </h3>
                  <p className="text-[14px] leading-5 text-muted">
                    {lower ? "Rated lower" : "Rated about as highly, or higher"}: {score.rating}, likely {score.lower} to {score.upper}
                    {model.preview && ", preview"}{model.openWeights && ", open"}
                  </p>
                </div>
                <p className="text-[16px] sm:text-right">
                  <span className="font-semibold tabular-nums">{formatBill(cost.month)}</span> a month
                  <span className="block text-[14px] text-muted">{formatBill(month - cost.month)} less</span>
                </p>
                <button type="button" onClick={() => onChoose(model.slug)} className="btn btn-secondary btn-sm justify-self-start">
                  Use this<span className="sr-only">: {model.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Everything is worked out here in the browser. No number is stored or sent. */
export function CostCalculator({ models }: { models: PricedModel[] }) {
  const [values, setValues] = useState(() => typed(EXAMPLES[0].usage));
  const [task, setTask] = useState<Task>(EXAMPLES[0].task);
  const [picked, setPicked] = useState<string | null>(null);
  const linked = useHash();
  const bySlug = (slug: string | null) => models.find((model) => model.slug === slug);
  const model = bySlug(picked) ?? bySlug(linked) ?? models[0];
  const usage = readUsage(values);
  const cost = usage && costOf(model, usage);
  const labs = LABS.map(({ slug, name }) => ({ name, own: models.filter((entry) => entry.lab === slug) })).filter(({ own }) => own.length > 0);

  return (
    <div className="space-y-12">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-8">
        <form aria-label="Your work" onSubmit={(event) => event.preventDefault()} className="card grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-7">
          <div>
            <p id="cost-examples" className="mb-2 text-[16px] font-semibold">Start from an example</p>
            <div role="group" aria-labelledby="cost-examples" className="switch">
              {EXAMPLES.map((example) => {
                const start = typed(example.usage);
                const on = task === example.task && FIELDS.every(({ key }) => values[key] === start[key]);
                return (
                  <button key={example.label} type="button" aria-pressed={on} onClick={() => { setValues(start); setTask(example.task); }}>{example.label}</button>
                );
              })}
            </div>
            <p className="mt-2 text-[14px] leading-5 text-muted">Made-up numbers to begin with. Change them to match your own usage.</p>
          </div>
          <div>
            <label htmlFor="cost-model" className="text-[16px] font-semibold">Model</label>
            <select id="cost-model" className="field mt-1.5 max-lg:scroll-mb-24" value={model.slug} onChange={(event) => setPicked(event.target.value)}>
              {labs.map(({ name, own }) => (
                <optgroup key={name} label={name}>
                  {own.map((entry) => <option key={entry.slug} value={entry.slug}>{entry.name}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cost-task" className="text-[16px] font-semibold">What is it for?</label>
            <select id="cost-task" className="field mt-1.5 max-lg:scroll-mb-24" value={task} onChange={(event) => setTask(event.target.value as Task)}>
              {TASKS.map(({ slug, label }) => <option key={slug} value={slug}>{label}</option>)}
            </select>
            <p className="mt-1.5 text-[14px] leading-5 text-muted">Decides which ratings we compare. It does not change the cost.</p>
          </div>
          <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
            {FIELDS.map((field) => (
              <Amount key={field.key} field={field} value={values[field.key]} onChange={(value) => setValues((old) => ({ ...old, [field.key]: value }))} />
            ))}
          </div>
          <p className="text-[14px] leading-5 text-muted">Your numbers stay in this browser.</p>
          {/* On a phone the bill is below the form, so its total follows the reader down. */}
          {cost && (
            <p aria-hidden="true" className="sticky bottom-3 flex items-baseline justify-between gap-3 rounded-[8px] border border-rule bg-surface px-4 py-3 text-[14px] text-muted shadow-[var(--lift-hover)] lg:hidden">
              <span className="font-display text-[24px] leading-none text-fg tabular-nums">{formatBill(cost.month)}</span> a month
            </p>
          )}
        </form>

        <section aria-label="Your cost" className="card p-5 sm:p-7 lg:sticky lg:top-24">
          {usage && cost ? (
            <>
              {!fits(model, usage) && (
                <p role="alert" className="mb-5 border-l-4 border-rule-strong pl-4 text-[16px] font-semibold leading-6">
                  One request this size is too big for {model.name}. It handles up to {formatTokens(model.contextTokens)} tokens in all
                  {model.outputTokens !== null && `, and answers of up to ${formatTokens(model.outputTokens)}`}.
                </p>
              )}
              <Bill model={model} usage={usage} cost={cost} />
              <p className="mt-2 text-[14px] leading-6 text-muted">
                List prices, before tax and discounts. A year is 12 of these months. Some labs also charge to store cached input, which is not counted here.
              </p>
            </>
          ) : (
            <p role="status" className="text-[18px]">Correct the marked number to see the cost.</p>
          )}
        </section>
      </div>
      {usage && cost && (
        <CheaperList options={cheaperModels(models, model, usage, task)} chosen={model} month={cost.month} task={task} onChoose={setPicked} />
      )}
    </div>
  );
}
