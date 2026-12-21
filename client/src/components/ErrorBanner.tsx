// The banner for an error answer, by `code` (D105). A 429 adds the wait
// from its Retry-After header.
import { Alert } from '@mui/material';
import type { ReactNode } from 'react';
import { bannerText, waitText } from '../api/errors';
import type { ApiError } from '../api/http';

export function ErrorBanner(props: { error: ApiError; action?: ReactNode }) {
  const { error } = props;
  const seconds = error.retryAfterSeconds;
  return (
    <Alert severity="error" action={props.action} sx={{ mb: 3 }}>
      {bannerText(error.code)}
      {seconds !== undefined && <div>You can try again in {waitText(seconds)}.</div>}
    </Alert>
  );
}
