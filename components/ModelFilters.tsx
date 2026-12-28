import type { ReactNode } from "react";

import { BUDGETS, type ModelQuery } from "@/lib/model-choose";
import { LABS, TASKS } from "@/lib/models";

function Choice({ name, label, value, children }: { name: string; label: string; value: string; children: ReactNode }) {
  return (
    <label className="flex flex-col justify-between text-[14px] font-medium">
      {label}
      <select name={name} defaultValue={value} className="field mt-1.5 font-normal">{children}</select>
    </label>
  );
}

/** A plain GET form: it works without JavaScript, and every answer has its own address. */
export function ModelFilters({ query }: { query: ModelQuery }) {
  return (
    <form action="/models" method="get" aria-label="Find a model" className="grid grid-cols-2 gap-x-3 gap-y-3 sm:gap-x-4 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end">
      <Choice name="task" label="What is it for?" value={query.task}>
        {TASKS.map((task) => <option key={task.slug} value={task.slug}>{task.label}</option>)}
      </Choice>
      <Choice name="budget" label="Budget" value={query.budget}>
        {BUDGETS.map((budget) => <option key={budget.slug} value={budget.slug}>{budget.label}</option>)}
      </Choice>
      <Choice name="open" label="How will you run it?" value={query.open ? "1" : ""}>
        <option value="">Anywhere</option>
        <option value="1">On my own machines (open models)</option>
      </Choice>
      <Choice name="lab" label="Made by" value={query.lab ?? ""}>
        <option value="">Any lab</option>
        {LABS.map((lab) => <option key={lab.slug} value={lab.slug}>{lab.name}</option>)}
      </Choice>
      <button type="submit" className="btn btn-primary col-span-2 sm:order-last sm:justify-self-start lg:order-none lg:col-span-1">Show models</button>
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[14px] col-span-2 lg:col-span-5">
        <input type="checkbox" name="retired" value="1" defaultChecked={query.retired} className="h-[18px] w-[18px] accent-accent" />
        Include models being retired
      </label>
    </form>
  );
}
