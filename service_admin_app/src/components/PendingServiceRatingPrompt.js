import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../hooks/useAuth';
import { customerApi } from '../api/resources';
import { CompletionRatingPopup } from './CompletionRatingPopup';
import { getErrorMessage } from '../utils/errors';

/** Covers completions while the customer is elsewhere in the app; submitting a return visit is not polling. */
export function PendingServiceRatingPrompt() {
  const { user } = useAuth();

  const [listening, setListening] = useState(true);
  const [pending, setPending] = useState(null);
  const [jobComplete, setJobComplete] = useState(false);
  const [dismissedId, setDismissedId] = useState(null);
  const [stars, setStars] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const check = useCallback(async () => {
    if (!listening || submitted || !user || user.role !== 'customer') return;
    try {
      const result = await customerApi.pendingServiceRating();
      if (result?.pending?.id) setPending(result.pending);
    } catch {
      // The completion screen has its own retry path; a background lookup must not interrupt the current screen.
    }
  }, [listening, submitted, user]);

  useFocusEffect(useCallback(() => {
    if (!listening || submitted || !user || user.role !== 'customer') return undefined;
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, [check, listening, submitted, user]));

  useEffect(() => {
    if (listening && user) setSubmitted(false);
  }, [listening, user]);

  const finish = () => {
    setPending(null);
    setJobComplete(false);
    setStars(0);
    setFeedback('');
    setError('');
  };
  const close = () => {
    if (pending?.id) setDismissedId(String(pending.id));
    finish();
  };

  const submit = async () => {
    if (!pending?.id || !stars) {
      setError('Select a star rating before submitting.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await customerApi.submitServiceRating(pending.id, { rating: stars, feedback: feedback.trim() });
      setSubmitted(true);
      setJobComplete(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const visible = Boolean(pending?.id && !submitted && String(pending.id) !== dismissedId);
  return (
    <CompletionRatingPopup
      visible={visible}
      partnerName={pending?.partnerName}
      average={pending?.partnerRating?.average}
      reviewCount={pending?.partnerRating?.count}
      selectedRating={stars}
      feedback={feedback}
      loading={loading}
      submitted={jobComplete}
      error={error}
      onSelect={setStars}
      onFeedback={setFeedback}
      onSubmit={submit}
      onAcknowledge={finish}
      onDiscard={close}
      onCancel={close}
    />
  );
}
