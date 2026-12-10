//! إبقاء النظام مستيقظًا أثناء التلاوة النشطة فقط، مع السماح للشاشة بالانطفاء.

#[cfg(windows)]
use std::time::Duration;
use std::time::Instant;

#[cfg(any(windows, test))]
const ES_CONTINUOUS: u32 = 0x8000_0000;
#[cfg(any(windows, test))]
const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
#[cfg(test)]
const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;

#[cfg(any(windows, test))]
const fn execution_state_flags(playing: bool) -> u32 {
    if playing {
        ES_CONTINUOUS | ES_SYSTEM_REQUIRED
    } else {
        ES_CONTINUOUS
    }
}

#[cfg(windows)]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn SetThreadExecutionState(execution_state: u32) -> u32;
}

/// This object must be used from one long-lived thread because Windows records
/// SetThreadExecutionState against the calling thread.
#[derive(Default)]
pub(crate) struct PlaybackPowerGuard {
    system_required: bool,
    retry_after: Option<Instant>,
    #[cfg(windows)]
    last_failure_log: Option<Instant>,
}

impl PlaybackPowerGuard {
    pub(crate) fn sync(&mut self, playing: bool) {
        if self.system_required == playing {
            return;
        }

        let now = Instant::now();
        if self
            .retry_after
            .is_some_and(|retry_after| now < retry_after)
        {
            return;
        }

        #[cfg(windows)]
        {
            // Deliberately omit ES_DISPLAY_REQUIRED: a recitation must not keep
            // the display on. ES_CONTINUOUS holds only the system-idle request
            // until this same monitor thread clears it after pause/stop/end.
            // SAFETY: this stable background thread owns and clears its own
            // execution state, and passes only documented flag values.
            if unsafe { SetThreadExecutionState(execution_state_flags(playing)) } == 0 {
                let should_log = self.last_failure_log.map_or(true, |last| {
                    now.duration_since(last) >= Duration::from_secs(30)
                });
                if should_log {
                    eprintln!("Tarteel could not update Windows playback power state");
                    self.last_failure_log = Some(now);
                }
                self.retry_after = Some(now + Duration::from_secs(5));
                return;
            }
        }

        self.system_required = playing;
        self.retry_after = None;
        #[cfg(windows)]
        {
            self.last_failure_log = None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn active_recitation_prevents_system_idle_sleep_without_forcing_display_on() {
        let flags = execution_state_flags(true);
        assert_ne!(flags & ES_CONTINUOUS, 0);
        assert_ne!(flags & ES_SYSTEM_REQUIRED, 0);
        assert_eq!(flags & ES_DISPLAY_REQUIRED, 0);
    }

    #[test]
    fn inactive_recitation_clears_the_system_idle_requirement() {
        let flags = execution_state_flags(false);
        assert_ne!(flags & ES_CONTINUOUS, 0);
        assert_eq!(flags & ES_SYSTEM_REQUIRED, 0);
        assert_eq!(flags & ES_DISPLAY_REQUIRED, 0);
    }

    #[test]
    fn power_requirement_tracks_play_pause_and_end_transitions() {
        let mut guard = PlaybackPowerGuard::default();
        guard.sync(true);
        assert!(guard.system_required);
        guard.sync(false);
        assert!(!guard.system_required);
    }
}
