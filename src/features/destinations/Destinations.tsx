/**
 * The four destinations before their content exists (S0). Each says what it
 * will hold, plainly, so a test build is never mistaken for a broken one.
 * Specialised culinary components start inside their feature, in the slice
 * that brings real content (GUS_ARCHITECTURE §11.3).
 */

import { Focused } from '../../ui/compositions/Compositions';
import { EmptyState, PageHeading } from '../../ui/primitives/Page';

function Placeholder({ title, holds, arrives }: { title: string; holds: string; arrives: string }) {
  return (
    <Focused>
      <PageHeading title={title}>{title}</PageHeading>
      <EmptyState heading="Not built yet">
        <p>{holds}</p>
        <p class="text-muted">{arrives}</p>
      </EmptyState>
    </Focused>
  );
}

export function TodayScreen() {
  return (
    <Placeholder
      title="Today"
      holds="Today will hold the prep sheet, the advisory plan, timers and what's running now."
      arrives="It comes after the library, capture and the journal, because it builds on them."
    />
  );
}

export function JournalScreen() {
  return (
    <Placeholder
      title="Journal"
      holds="The journal will hold observations, hypotheses, findings and lessons, and the investigations that connect them."
      arrives="It arrives once captures and evidence exist to write about."
    />
  );
}

export function KitchenScreen() {
  return (
    <Placeholder
      title="Kitchen"
      holds="Kitchen will hold your section and pars, opening and closing, menus, production and labels, orders, costing and waste."
      arrives="It arrives after Today."
    />
  );
}

export function NotFoundScreen() {
  return (
    <Focused>
      <PageHeading title="Not found">Nothing here</PageHeading>
      <p>
        This address doesn't lead anywhere in Gus. <a href="/">Go to Today</a>.
      </p>
    </Focused>
  );
}
