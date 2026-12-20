import { CapabilityCard } from './CapabilityCard.js';
import { getJson } from '../api/client.js';

type Suggestion = { title: string; reason?: string };

async function loadWorkoutSuggestions() {
  const email = encodeURIComponent('mona@example.com');
  const { suggestions } = await getJson<{ suggestions: Suggestion[] }>(`/api/workouts/suggestions/${email}`);
  return suggestions;
}

export default function Workouts() {
  return (
    <CapabilityCard
      title="Workout suggestions"
      description="Recommend workouts from activity patterns."
      emptyMessage="No workout suggestions found."
      loadItems={loadWorkoutSuggestions}
      renderItem={(suggestion) => `${suggestion.title}${suggestion.reason ? ` — ${suggestion.reason}` : ''}`}
    />
  );
}
