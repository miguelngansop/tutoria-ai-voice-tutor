-- ============================================================================
-- Tutoria — give each classeur (study_set) a discipline.
--
-- The app already has a subject-icon system (SubjectKey: biology, calculus,
-- history, cs, chemistry, default) but no column stored it, so real classeurs
-- always rendered the "default" icon. This persists the chosen discipline so
-- the right SubjectIcon shows across the app.
-- ============================================================================

alter table study_sets
  add column if not exists subject text default 'default';  -- a SubjectKey value
