import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { aiApi } from '../api/client';
import { buildRecommendationSignature, recommendStorage, quizStorage } from '../lib/storage';
import { useAuth } from '../context/AuthContext';
import Button from '../components/Button';
import MatchBar from '../components/MatchBar';
import Input from '../components/Input';
import LinearBuffer from '../components/LinearBuffer';
import { RecommendationSkeleton } from '../components/Skeleton';

const LOADING_STEPS = [
  'Reading your career quiz answers…',
  'Matching careers to your profile…',
  'Building skill gap analysis…',
  'Preparing courses and roadmap…',
];

const asArray = (value) => (Array.isArray(value) ? value : []);

const asText = (value) => {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object') {
    return value.text || value.title || value.name || value.description || JSON.stringify(value);
  }
  return String(value);
};

const safeHttpUrl = (value) => {
  if (typeof value !== 'string') return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
  } catch {
    return '';
  }
};

const normalizeRecommendation = (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return {
    ...data,
    careers: asArray(data.careers).filter((c) => c && typeof c === 'object'),
    missingSkills: asArray(data.missingSkills).filter((s) => s && typeof s === 'object'),
    recommendedCourses: asArray(data.recommendedCourses).filter((c) => c && typeof c === 'object'),
    roadmap: asArray(data.roadmap).filter((p) => p && typeof p === 'object'),
    personalizedGuidance: asText(data.personalizedGuidance),
  };
};

export default function Recommendations() {
  const { user } = useAuth();
  const [rec, setRec] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState('');
  const [loadingStep, setLoadingStep] = useState(0);
  const hasQuiz = !!quizStorage.get()?.career?.summaryText;

  useEffect(() => {
    setRec(normalizeRecommendation(recommendStorage.get()));
  }, []);

  useEffect(() => {
    if (!loading) return;
    setLoadingStep(0);
    const interval = setInterval(() => {
      setLoadingStep((s) => (s + 1) % LOADING_STEPS.length);
    }, 2800);
    return () => clearInterval(interval);
  }, [loading]);

  const generate = async () => {
    setError('');
    if (!hasQuiz) {
      setError('Take career quiz before generate recommendation');
      return;
    }

    const signature = buildRecommendationSignature(notes, user);
    const cached = normalizeRecommendation(recommendStorage.getForSignature(signature));
    if (cached) {
      setRec(cached);
      return;
    }

    setLoading(true);
    try {
      const { recommendation } = await aiApi.recommend(notes, user);
      const normalized = normalizeRecommendation(recommendation);
      if (!normalized) {
        throw new Error('Received an unexpected recommendation format. Please try again.');
      }
      recommendStorage.save(normalized, signature);
      setRec(normalized);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const priorityColor = (p) => {
    if (p === 'high') return 'text-rust';
    if (p === 'medium') return 'text-sage';
    return 'text-mist';
  };

  return (
    <div className="soft-enter">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-semibold">Career match</h1>
        <p className="text-slate text-sm mt-1">
          Complete the career quiz first for best results. AI analyzes your answers + profile.
        </p>
      </header>

      {!hasQuiz && (
        <div className="mb-6 p-4 bg-rust/10 border border-rust/20 rounded-lg text-sm shadow-card">
          <Link to="/quiz" className="text-rust font-medium hover:underline">
            Take the 6-question career quiz →
          </Link>{' '}
          first so AI can analyze your answers properly.
        </div>
      )}

      <div className="surface rounded-lg p-4 mb-8 sm:p-6">
        <Input label="Extra notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error && <p className="text-sm text-rust mt-3">{error}</p>}

        {loading && (
          <div className="mt-5 p-4 bg-cream/40 rounded-lg border border-cream">
            <LinearBuffer active={loading} label={LOADING_STEPS[loadingStep]} />
            <p className="text-xs text-mist mt-3">
              Generating your report — usually takes 15–45 seconds
            </p>
          </div>
        )}

        <Button variant="accent" className="mt-4 w-full sm:w-auto" onClick={generate} disabled={loading}>
          {loading ? 'Analyzing…' : 'Generate recommendations'}
        </Button>
      </div>

      {loading && <RecommendationSkeleton />}

      {rec && !loading && (
        <div className="space-y-8">
          <section className="relative overflow-hidden bg-ink text-paper rounded-lg p-4 border border-white/10 shadow-lift sm:p-6">
            <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full border border-rust/30" />
            <h2 className="font-display text-xl font-semibold mb-3">Top career paths</h2>
            <ul className="space-y-5">
              {rec.careers.map((c, i) => (
                <li key={`${asText(c.careerName)}-${i}`}>
                  <h3 className="text-lg font-semibold mb-2">{asText(c.careerName) || 'Career path'}</h3>
                  <MatchBar score={Number(c.matchScore) || 0} rank={i + 1} />
                  <p className="text-sm text-paper/75 mt-3">{asText(c.summary)}</p>
                </li>
              ))}
            </ul>
          </section>

          {rec.personalizedGuidance && (
            <section className="bg-sage/10 border border-sage/20 rounded-lg p-5">
              <h2 className="font-display text-lg font-semibold text-sage mb-2">Guidance</h2>
              <p className="text-sm text-slate">{asText(rec.personalizedGuidance)}</p>
            </section>
          )}

          <div className="grid md:grid-cols-2 gap-6">
            <section className="surface rounded-lg p-4 sm:p-6">
              <h2 className="font-display text-lg font-semibold mb-4">Skill gaps</h2>
              <ul className="space-y-3">
                {rec.missingSkills.map((s, i) => {
                  const priority = asText(s.priority);
                  return (
                    <li key={`${asText(s.skill)}-${i}`} className="text-sm">
                      <span className="font-medium">{asText(s.skill)}</span>
                      <span className={`ml-2 text-xs uppercase ${priorityColor(priority)}`}>{priority}</span>
                      <p className="text-slate mt-0.5">{asText(s.reason)}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="surface rounded-lg p-4 sm:p-6">
              <h2 className="font-display text-lg font-semibold mb-4">Courses</h2>
              <ul className="space-y-4">
                {rec.recommendedCourses.map((c, i) => {
                  const href = safeHttpUrl(c.url);
                  return (
                    <li key={i} className="text-sm">
                      <p className="font-medium">{asText(c.title)}</p>
                      <p className="text-mist text-xs">{asText(c.platform)}</p>
                      {href && (
                        <a href={href} target="_blank" rel="noreferrer" className="text-rust text-xs hover:underline">
                          View →
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <section className="surface rounded-lg p-4 sm:p-6">
            <h2 className="font-display text-lg font-semibold mb-5">Learning roadmap</h2>
            <div className="pl-6 border-l-2 border-cream space-y-8">
              {rec.roadmap.map((phase, i) => (
                <div key={`${asText(phase.phase)}-${i}`}>
                  <h3 className="font-semibold">{asText(phase.phase)}</h3>
                  <ul className="mt-2 text-sm text-slate space-y-1">
                    {asArray(phase.goals).map((g, gi) => (
                      <li key={`${asText(g)}-${gi}`}>→ {asText(g)}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {!rec && !loading && (
        <p className="text-center text-mist py-16">Complete your profile, then generate recommendations.</p>
      )}
    </div>
  );
}
