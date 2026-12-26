import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import { toast } from 'react-hot-toast'

const BUCKETS = [
  { value: '0-5', label: '0–5', sub: 'runs' },
  { value: '6-10', label: '6–10', sub: 'runs' },
  { value: '11+', label: '11+', sub: 'runs' },
]

export default function PredictionBox({ matchId, user }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [myPrediction, setMyPrediction] = useState(null)
  const [overLocked, setOverLocked] = useState(false)
  const [target, setTarget] = useState({ innings: 1, over: 1, available: true })

  const fetchPredictionState = useCallback(async () => {
    if (!user?.id) return
    try {
      const [scoreRes, matchRes] = await Promise.all([
        api.get(`/matches/${matchId}/scorecard`),
        api.get(`/matches/${matchId}`),
      ])
      const scorecard = scoreRes.data
      const match = matchRes.data
      const innings = scorecard.currentInnings || 1
      const over = scorecard.currentOver || 1
      const lockedOvers = match?.lockedOvers || []
      let predictionTarget = { innings, over, available: true }
      if (lockedOvers.includes(`${innings}-${over}`)) {
        predictionTarget = null
        for (let candidateInnings = innings; candidateInnings <= 2 && !predictionTarget; candidateInnings += 1) {
          const firstOver = candidateInnings === innings ? over + 1 : 1
          for (let candidateOver = firstOver; candidateOver <= 20; candidateOver += 1) {
            if (!lockedOvers.includes(`${candidateInnings}-${candidateOver}`)) {
              predictionTarget = { innings: candidateInnings, over: candidateOver, available: true }
              break
            }
          }
        }
      }
      setTarget(predictionTarget || { innings, over, available: false })
      setOverLocked(!predictionTarget)
      if (!predictionTarget) {
        setMyPrediction(null)
        return
      }

      const predRes = await api.get(`/matches/${matchId}/predictions`, {
        params: { innings: predictionTarget.innings, over: predictionTarget.over },
      })
      const list = Array.isArray(predRes.data) ? predRes.data : []
      setMyPrediction(list[0] || null)
    } catch (err) {
      console.error('Failed to load prediction state', err)
    }
  }, [matchId, user?.id])

  useEffect(() => {
    fetchPredictionState()
    const timer = setInterval(fetchPredictionState, 5000)
    return () => clearInterval(timer)
  }, [fetchPredictionState])

  useEffect(() => {
    const handleScored = () => fetchPredictionState()
    window.addEventListener('krikbuzz-prediction-scored', handleScored)
    return () => window.removeEventListener('krikbuzz-prediction-scored', handleScored)
  }, [fetchPredictionState])

  const submitPrediction = async (bucket) => {
    if (!user?.id) {
      toast.error('Please log in to predict')
      return
    }
    if (overLocked || !target.available) {
      toast.error('Predictions are locked for this over')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await api.post(`/matches/${matchId}/predictions`, {
        innings: target.innings,
        over: target.over,
        bucket,
      })
      setMyPrediction(res.data)
      toast.success('Prediction saved!')
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to submit prediction'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      data-testid="prediction-box"
      className="glass-card animate-slide-up"
    >
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <h2 className="card-title">Predict Over</h2>
        <span className="text-[11px] font-medium text-emerald-200/80 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full tabular-nums">
          Inn {target.innings} • Ov {target.over}
        </span>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-3">
          {error}
        </div>
      )}

      <p className="mb-3 text-xs leading-relaxed text-white/55">
        Predict the total runs in this over, including extras. Exact range earns 10 points; a neighboring range earns 3.
      </p>

      <div className="grid grid-cols-3 gap-2">
        {BUCKETS.map((b) => {
          const isSelected = myPrediction?.bucket === b.value
          return (
            <button
              key={b.value}
              type="button"
              aria-label={`Predict ${b.label} runs for over ${target.over}`}
              onClick={() => submitPrediction(b.value)}
              disabled={loading || overLocked || !target.available || !!myPrediction}
              className={`rounded-xl py-3 px-2 border text-center transition-all duration-150 ${
                isSelected
                  ? 'bg-emerald-500 border-emerald-300 text-emerald-950 shadow-md shadow-emerald-950/40'
                  : 'bg-black/25 border-white/15 text-white hover:border-emerald-400/60 hover:bg-emerald-500/10 disabled:opacity-45 disabled:cursor-not-allowed'
              }`}
            >
              <div className="text-sm font-extrabold leading-tight">{b.label}</div>
              <div className={`text-[10px] mt-0.5 ${isSelected ? 'text-emerald-950/75 font-semibold' : 'text-white/45'}`}>
                {b.sub}
              </div>
            </button>
          )
        })}
      </div>

      <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-white/60">
        <span className="text-white/55">One prediction per over</span>
        <span className="text-emerald-400 font-semibold">Exact: 10 pts</span>
      </div>

      {!target.available ? (
        <p className="mt-3 text-xs text-white/55 text-center">
          No unlocked over is available for predictions.
        </p>
      ) : myPrediction ? (
        <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
          <span className="text-emerald-300 font-semibold">
            ✓ Locked: {myPrediction.bucket} runs
          </span>
          {myPrediction.points != null && (
            <span className="text-amber-300 font-bold">+{myPrediction.points} pts</span>
          )}
        </div>
      ) : overLocked ? (
        <p className="mt-3 text-xs text-amber-300/90 text-center bg-amber-500/10 border border-amber-400/20 rounded-lg py-1.5">
          Over in progress — predictions locked
        </p>
      ) : (
        <p className="mt-3 text-[11px] text-white/45 text-center">
          Runs scored by both batters and extras count toward the over total.
        </p>
      )}
    </div>
  )
}
