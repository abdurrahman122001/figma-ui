import React from 'react';
import { AMR_Human_Overview_IsolateSUM } from './AMR_Human_Overview_IsolateSUM';
import { AMR_Human_Overview_PairSUM } from './AMR_Human_Overview_PairSUM';
import { AMR_Human_Overview_MonitorSUM } from './AMR_Human_Overview_MonitorSUM';
import { AMR_Human_Overview_MonitorSUM_NoLimit } from './AMR_Human_Overview_MonitorSUM_NoLimit';

export function AMR_Human_Overview_Combined() {
  return (
    <div className="bg-white rounded-lg border p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">AMR Surveillance Overview</h2>
          <p className="text-sm text-muted-foreground">Key pathogen prevalence, resistance signals, and surveillance priorities</p>
        </div>
      </div>
      
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Top 5 Pathogens Section */}
        <div className="space-y-4">
          <div className="border-b pb-2">
            <h3 className="text-sm font-medium text-gray-900">Top 5 Pathogens</h3>
            <p className="text-xs text-muted-foreground">Share of all bacterial isolates</p>
          </div>
          <AMR_Human_Overview_IsolateSUM />
        </div>

        {/* Top Resistance Signals Section */}
        <div className="space-y-4">
          <div className="border-b pb-2">
            <h3 className="text-sm font-medium text-gray-900">Top Resistance Signals</h3>
            <p className="text-xs text-muted-foreground">Highest % resistance pairs with n≥30 total tested</p>
          </div>
          <AMR_Human_Overview_PairSUM />
        </div>

        {/* Key Sentinel Phenotypes Section */}
        <div className="space-y-4">
          <div className="border-b pb-2">
            <h3 className="text-sm font-medium text-gray-900">Key Sentinel Phenotypes</h3>
            <p className="text-xs text-muted-foreground">All surveillance priorities (no sample size limit)</p>
          </div>
          <AMR_Human_Overview_MonitorSUM_NoLimit />
        </div>
      </div>
    </div>
  );
}