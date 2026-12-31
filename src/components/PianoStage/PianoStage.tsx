import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import {
  PianoStageApp,
  type PianoStageOptions,
} from '../../services/visual/PianoStageApp';
import { useAudioStore } from '../../stores/useAudioStore';
import { usePracticeStore } from '../../stores/usePracticeStore';
import {
  getActiveThemePalette,
  useVisualStore,
} from '../../stores/useVisualStore';
import { logger } from '../../utils/logger';

export function PianoStage() {
  const { t } = useTranslation('music');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PianoStageApp | null>(null);

  const theme = useVisualStore((state) => state.theme);
  const visualConfig = useVisualStore((state) => state.visualConfig);
  const mode = usePracticeStore((state) => state.mode);
  const handFilter = usePracticeStore((state) => state.handFilter);
  const qwertyBaseOctave = usePracticeStore((state) => state.qwertyConfig.baseOctave);
  const qwertyOctaveOffset = usePracticeStore((state) => state.qwertyOctaveOffset);

  const options: PianoStageOptions = {
    themeMode: theme.mode,
    palette: getActiveThemePalette(theme),
    visualConfig,
    mode,
    handFilter,
    qwertyBaseOctave,
    qwertyOctaveOffset,
  };

  const latestOptionsRef = useRef<PianoStageOptions>(options);
  latestOptionsRef.current = options;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const stage = new PianoStageApp(
      audioRuntime.getSceneBridge(),
      latestOptionsRef.current,
      {
        onNoteOn: (midi, velocity) => {
          if (!useAudioStore.getState().initialized) {
            void audioRuntime.initializeAudio().then((ok) => {
              if (ok) {
                audioRuntime.handleUserNoteOn(midi, velocity);
              }
            });
            return;
          }
          audioRuntime.handleUserNoteOn(midi, velocity);
        },
        onNoteOff: (midi) => {
          audioRuntime.handleUserNoteOff(midi);
        },
      },
    );

    stageRef.current = stage;
    void stage.init(container).catch((error) => {
      logger.error('PianoStage', 'Nepodařilo se inicializovat PixiJS v8 scénu', error);
    });

    return () => {
      stage.destroy();
      if (stageRef.current === stage) {
        stageRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    stageRef.current?.updateOptions(options);
  });

  return (
    <div
      ref={containerRef}
      role="region"
      tabIndex={-1}
      data-piano-stage="true"
      className="relative h-full w-full overflow-hidden select-none focus:outline-none"
      aria-label={t('stage.ariaLabel')}
    />
  );
}
