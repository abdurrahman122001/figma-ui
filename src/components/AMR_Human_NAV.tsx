import React from 'react';
import { Button } from './ui/button';

interface AMR_Human_NAVProps {
  currentView: string;
  setCurrentView: (view: string) => void;
}

export function AMR_Human_NAV({ currentView, setCurrentView }: AMR_Human_NAVProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant={currentView === 'overview' ? 'default' : 'outline'}
        onClick={() => setCurrentView('overview')}
      >
        Overview
      </Button>
      <Button
        variant={currentView === 'resistance-heat-map' ? 'default' : 'outline'}
        onClick={() => setCurrentView('resistance-heat-map')}
      >
        Resistance Heat Map
      </Button>
      <Button
        variant={currentView === 'amb-profiles' ? 'default' : 'outline'}
        onClick={() => setCurrentView('amb-profiles')}
      >
        Antimicrobial Profile
      </Button>
      <Button
        variant={currentView === 'isolate-analytics' ? 'default' : 'outline'}
        onClick={() => setCurrentView('isolate-analytics')}
      >
        Pathogen Profile
      </Button>
      <Button
        variant={currentView === 'mdr-profile' ? 'default' : 'outline'}
        onClick={() => setCurrentView('mdr-profile')}
      >
        Multi-Drug Resistance Profile
      </Button>
      <Button
        variant={currentView === 'hai-profile' ? 'default' : 'outline'}
        onClick={() => setCurrentView('hai-profile')}
      >
        Hospital-Acquired Infection Profile
      </Button>
    </div>
  );
}