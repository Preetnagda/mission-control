import { useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { clearSession } from './session'

/**
 * Tokens cannot be refreshed, so a 401 means logging in again. Returns a
 * predicate: true when the error was a 401 and the redirect has been started,
 * false when the caller still needs to report the error itself.
 */
export function useHandleUnauthorized(): (error: unknown) => boolean {
  const navigate = useNavigate()
  const { organizationId } = useParams()

  return useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError) || error.status !== 401) return false
      clearSession()
      navigate(`/o/${organizationId}/login`, { replace: true })
      return true
    },
    [navigate, organizationId],
  )
}
