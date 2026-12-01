import { redirect } from 'next/navigation'

// Subjects no longer has its own menu page — the per-subject overview lives on
// the dashboard. Kept as a redirect so old links and bookmarks still land.
// Per-subject detail pages (/student/subjects/[subject]) are unchanged.
export default function SubjectsPage() {
  redirect('/student/dashboard#subjects')
}
