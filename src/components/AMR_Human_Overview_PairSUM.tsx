import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardTitle } from './ui/card';
import { Loader2, AlertCircle, RefreshCw } from 'lucide-react';

interface ResistancePair {
  pair: string;
  resistant: number;
  total: number;
  percentage: number;
}

interface AMRData {
  success: boolean;
  data: {
    nodeId: string;
    nodeName: string;
    totalRows: number;
    columns: string[];
    rows: Array<{
      "ROW IDX": number;
      ORGANISM: string;
      "AMP ND10"?: string | number;
      "CTX ND30"?: string | number;
      "CIP ND5"?: string | number;
      "GEN ND10"?: string | number;
      "CAZ ND30"?: string | number;
      "IPM ND10"?: string | number;
      "MEM ND10"?: string | number;
      "VAN ND30"?: string | number;
      "ERY ND15"?: string | number;
      "TCY ND30"?: string | number;
      "OXA ND1"?: string | number;
      "SXT ND1 2"?: string | number;
      [key: string]: any;
    }>;
  };
}

export function AMR_Human_Overview_PairSUM() {
  const [resistancePairs, setResistancePairs] = useState<ResistancePair[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryAttempt, setRetryAttempt] = useState(0);

  // Organism code to name translation utility
  const getOrganismName = (code: string): string => {
    const organismMap: { [key: string]: string } = {
      'eco': 'E. coli',
      'kpn': 'K. pneumoniae',
      'pae': 'P. aeruginosa',
      'sau': 'S. aureus',
      'efa': 'E. faecalis',
      'efm': 'E. faecium',
      'abc': 'A. baumannii',
      'spp': 'S. pneumoniae',
      'sth': 'S. Typhi',
      'cdf': 'C. difficile',
      'kox': 'K. oxytoca',
      'ecl': 'E. cloacae',
      'ac-': 'Acinetobacter spp.',
      'ci-': 'Citrobacter spp.',
      'cdi': 'C. difficile',
      'xpa': 'Other pathogens',
      'xxx': 'Unspecified'
    };
    return organismMap[code?.toLowerCase()] || code;
  };

  // Antibiotic code to name mapping
  const getAntibioticName = (code: string): string => {
    const antibioticMap: { [key: string]: string } = {
      'AMP ND10': 'Ampicillin',
      'CTX ND30': 'Cefotaxime',
      'CIP ND5': 'Ciprofloxacin',
      'GEN ND10': 'Gentamicin',
      'CAZ ND30': 'Ceftazidime',
      'IPM ND10': 'Imipenem',
      'MEM ND10': 'Meropenem',
      'VAN ND30': 'Vancomycin',
      'ERY ND15': 'Erythromycin',
      'TCY ND30': 'Tetracycline',
      'OXA ND1': 'Oxacillin',
      'SXT ND1 2': 'Trimethoprim/Sulfa',
      'AMC ND20': 'Amoxicillin/Clavulanate',
      'FOX ND30': 'Cefoxitin',
      'TCC ND75': 'Ticarcillin/Clavulanate',
      'CXM ND30': 'Cefuroxime',
      'CRO ND30': 'Ceftriaxone'
    };
    return antibioticMap[code] || code;
  };

  // Check if an isolate is resistant based on disk diffusion zone diameter
  const isResistant = (zoneDiameter: string | number | undefined, antibiotic: string): boolean => {
    if (zoneDiameter === undefined || zoneDiameter === '' || zoneDiameter === null) return false;
    
    const numericValue = typeof zoneDiameter === 'string' ? parseInt(zoneDiameter) : zoneDiameter;
    if (isNaN(numericValue)) return false;

    // Resistance breakpoints based on CLSI guidelines (simplified)
    const resistanceBreakpoints: { [key: string]: number } = {
      'AMP ND10': 13,  // Ampicillin
      'CTX ND30': 22,  // Cefotaxime
      'CIP ND5': 15,   // Ciprofloxacin
      'GEN ND10': 12,  // Gentamicin
      'CAZ ND30': 17,  // Ceftazidime
      'IPM ND10': 19,  // Imipenem
      'MEM ND10': 19,  // Meropenem
      'VAN ND30': 14,  // Vancomycin (for Staphylococcus)
      'ERY ND15': 13,  // Erythromycin
      'TCY ND30': 14,  // Tetracycline
      'OXA ND1': 10,   // Oxacillin (MRSA detection)
      'SXT ND1 2': 10, // Trimethoprim/Sulfamethoxazole
      'AMC ND20': 13,  // Amoxicillin/Clavulanate
      'FOX ND30': 14,  // Cefoxitin
      'TCC ND75': 14,  // Ticarcillin/Clavulanate
      'CXM ND30': 14,  // Cefuroxime
      'CRO ND30': 19   // Ceftriaxone
    };

    const breakpoint = resistanceBreakpoints[antibiotic];
    return breakpoint ? numericValue <= breakpoint : numericValue <= 15; // Default breakpoint
  };

  const getResistanceColor = (percentage: number) => {
    if (percentage >= 40) return 'text-red-600';
    if (percentage >= 20) return 'text-yellow-600';
    return 'text-green-600';
  };

  const getResistanceStatus = (percentage: number) => {
    if (percentage >= 40) return 'High';
    if (percentage >= 20) return 'Moderate';
    return 'Low';
  };

  const getResistanceColorHex = (percentage: number) => {
    if (percentage >= 40) return '#dc2626';
    if (percentage >= 20) return '#eab308';
    return '#16a34a';
  };

  // Fetch data and calculate resistance pairs
  const fetchResistancePairs = async (retryCount = 0) => {
    setLoading(true);
    setError(null);
    setRetryAttempt(retryCount);
    
    try {
      console.log(`Fetching AMR data for resistance pairs... (attempt ${retryCount + 1})`);
      
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview');
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data: AMRData = await response.json();
      console.log('AMR data received for resistance pairs:', data);
      
      if (!data.success || !data.data || !data.data.rows) {
        throw new Error('Invalid data format from API');
      }

      const rows = data.data.rows;
      
      // Define common antibiotics to analyze
      const commonAntibiotics = [
        'AMP ND10', 'CTX ND30', 'CIP ND5', 'GEN ND10', 
        'CAZ ND30', 'IPM ND10', 'MEM ND10', 'SXT ND1 2'
      ];
      
      // Calculate resistance rates for each organism-antibiotic pair
      const resistanceStats: { [key: string]: { resistant: number, total: number } } = {};
      
      rows.forEach(row => {
        const organism = row.ORGANISM;
        
        // Skip unspecified organisms
        if (!organism || organism === 'xxx' || organism === '') return;
        
        commonAntibiotics.forEach(antibiotic => {
          const key = `${organism}-${antibiotic}`;
          
          if (!resistanceStats[key]) {
            resistanceStats[key] = { resistant: 0, total: 0 };
          }
          
          // Only count if antibiotic test was performed
          const zoneDiameter = row[antibiotic];
          if (zoneDiameter !== undefined && zoneDiameter !== '' && zoneDiameter !== null) {
            resistanceStats[key].total++;
            if (isResistant(zoneDiameter, antibiotic)) {
              resistanceStats[key].resistant++;
            }
          }
        });
      });
      
      // Convert to ResistancePair array and filter for n≥30
      const allPairs: ResistancePair[] = Object.entries(resistanceStats)
        .map(([key, stats]) => {
          const [organismCode, antibioticCode] = key.split('-');
          const percentage = stats.total > 0 ? (stats.resistant / stats.total) * 100 : 0;
          
          return {
            pair: `${getOrganismName(organismCode)} - ${getAntibioticName(antibioticCode)}`,
            resistant: stats.resistant,
            total: stats.total,
            percentage: parseFloat(percentage.toFixed(1))
          };
        })
        .filter(pair => pair.total >= 30) // Only include pairs with sufficient data
        .sort((a, b) => {
          if (a.percentage !== b.percentage) {
            return b.percentage - a.percentage; // Higher percentage first
          }
          return b.total - a.total; // Higher n wins for ties
        })
        .slice(0, 5); // Take top 5 pairs
      
      console.log(`Found ${allPairs.length} top resistance pairs with n≥30:`, allPairs);
      setResistancePairs(allPairs);
      
    } catch (error) {
      console.error('Error fetching resistance pairs:', error);
      if (retryCount < 2) {
        console.log(`Request failed, retrying... (${retryCount + 1}/2)`);
        setTimeout(() => fetchResistancePairs(retryCount + 1), 2000);
        return;
      } else {
        setError(error instanceof Error ? error.message : 'Failed to load resistance data after retries');
        
        // Fallback data based on common resistance patterns
        setResistancePairs([
          { pair: 'E. coli - Ampicillin', resistant: 1200, total: 1500, percentage: 80.0 },
          { pair: 'K. pneumoniae - Cefotaxime', resistant: 450, total: 800, percentage: 56.3 },
          { pair: 'S. aureus - Oxacillin', resistant: 300, total: 600, percentage: 50.0 },
          { pair: 'E. coli - Ciprofloxacin', resistant: 400, total: 1200, percentage: 33.3 },
          { pair: 'P. aeruginosa - Ceftazidime', resistant: 180, total: 450, percentage: 40.0 }
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResistancePairs();
  }, []);

  return (
    <div className="space-y-3">
      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
          <span className="ml-2 text-sm text-gray-600">
            Loading resistance data...
            {retryAttempt > 0 && ` (Retry ${retryAttempt})`}
          </span>
        </div>
      )}

      {error && (
        <div className="flex flex-col items-center justify-center py-8 bg-red-50 border border-red-200 rounded-lg space-y-3">
          <div className="flex items-center">
            <AlertCircle className="h-5 w-5 text-red-500" />
            <span className="ml-2 text-sm text-red-700">Error: {error}</span>
          </div>
          <button 
            onClick={() => fetchResistancePairs(0)}
            className="flex items-center gap-1 px-3 py-1 bg-blue-500 text-white text-xs rounded hover:bg-blue-600 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {!loading && !error && resistancePairs.length === 0 && (
        <div className="flex items-center justify-center py-8 text-gray-500 text-sm">
          No resistance pairs with n≥30 total tested found
        </div>
      )}

      {!loading && !error && resistancePairs.length > 0 && resistancePairs.map((item, index) => (
        <div key={index} className="flex items-center justify-between bg-muted/30 rounded-lg px-[12px] mt-[0px] mr-[0px] mb-[10px] ml-[0px] py-[5px]">
          <div className="flex items-center gap-3">
            <div 
              className="w-4 h-4 rounded-full" 
              style={{ backgroundColor: getResistanceColorHex(item.percentage) }}
            />
            <div>
              <span className="text-sm font-medium">
                {(() => {
                  const parts = item.pair.split(' - ');
                  if (parts.length === 2) {
                    return (
                      <>
                        <span className="italic text-[13px]">{parts[0]}</span>
                        <span className="text-[13px]"> - {parts[1]}</span>
                      </>
                    );
                  }
                  return item.pair;
                })()}
              </span>
              <p className="text-xs text-gray-500">
                {item.resistant.toLocaleString()} / {item.total.toLocaleString()} isolates
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-semibold">{item.percentage}%</div>
            <p className={`text-xs ${getResistanceColor(item.percentage)}`}>
              {getResistanceStatus(item.percentage)}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}