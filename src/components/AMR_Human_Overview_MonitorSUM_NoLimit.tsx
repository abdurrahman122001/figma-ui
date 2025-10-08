import React, { useState, useEffect } from 'react';
import { Loader2, AlertCircle, RefreshCw } from 'lucide-react';

interface ResistancePattern {
  pattern: string;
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
      "AMC ND20"?: string | number;
      "FOX ND30"?: string | number;
      [key: string]: any;
    }>;
  };
}

export function AMR_Human_Overview_MonitorSUM_NoLimit() {
  const [resistancePatterns, setResistancePatterns] = useState<ResistancePattern[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryAttempt, setRetryAttempt] = useState(0);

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
    };

    const breakpoint = resistanceBreakpoints[antibiotic];
    return breakpoint ? numericValue <= breakpoint : numericValue <= 15; // Default breakpoint
  };

  // Define resistance patterns to monitor
  const getResistancePatterns = (rows: any[]): ResistancePattern[] => {
    const patterns: ResistancePattern[] = [];
    
    // Pattern 1: ESBL producers (resistant to 3rd gen cephalosporins)
    const esblCases = rows.filter(row => {
      const hasCephalosporinResistance = 
        isResistant(row['CTX ND30'], 'CTX ND30') || 
        isResistant(row['CAZ ND30'], 'CAZ ND30');
      
      const hasAmpicillinResistance = isResistant(row['AMP ND10'], 'AMP ND10');
      
      return hasCephalosporinResistance && hasAmpicillinResistance && 
             (row['CTX ND30'] !== undefined || row['CAZ ND30'] !== undefined);
    }).length;
    
    const totalTestedForESBL = rows.filter(row => 
      (row['CTX ND30'] !== undefined || row['CAZ ND30'] !== undefined) && 
      row['AMP ND10'] !== undefined
    ).length;
    
    if (totalTestedForESBL > 0) {
      patterns.push({
        pattern: 'ESBL Producers',
        resistant: esblCases,
        total: totalTestedForESBL,
        percentage: parseFloat(((esblCases / totalTestedForESBL) * 100).toFixed(1))
      });
    }
    
    // Pattern 2: MRSA (Oxacillin resistant S. aureus)
    const mrsaCases = rows.filter(row => 
      row.ORGANISM === 'sau' && 
      isResistant(row['OXA ND1'], 'OXA ND1') &&
      row['OXA ND1'] !== undefined
    ).length;
    
    const totalSAureusTested = rows.filter(row => 
      row.ORGANISM === 'sau' && row['OXA ND1'] !== undefined
    ).length;
    
    if (totalSAureusTested > 0) {
      patterns.push({
        pattern: 'MRSA',
        resistant: mrsaCases,
        total: totalSAureusTested,
        percentage: parseFloat(((mrsaCases / totalSAureusTested) * 100).toFixed(1))
      });
    }
    
    // Pattern 3: Carbapenem-resistant Enterobacteriaceae (CRE)
    const creCases = rows.filter(row => {
      const isEnterobacteriaceae = ['eco', 'kpn', 'ecl', 'kox', 'ci-'].includes(row.ORGANISM);
      const hasCarbapenemResistance = 
        isResistant(row['IPM ND10'], 'IPM ND10') || 
        isResistant(row['MEM ND10'], 'MEM ND10');
      
      return isEnterobacteriaceae && hasCarbapenemResistance && 
             (row['IPM ND10'] !== undefined || row['MEM ND10'] !== undefined);
    }).length;
    
    const totalTestedForCRE = rows.filter(row => {
      const isEnterobacteriaceae = ['eco', 'kpn', 'ecl', 'kox', 'ci-'].includes(row.ORGANISM);
      return isEnterobacteriaceae && (row['IPM ND10'] !== undefined || row['MEM ND10'] !== undefined);
    }).length;
    
    if (totalTestedForCRE > 0) {
      patterns.push({
        pattern: 'CRE',
        resistant: creCases,
        total: totalTestedForCRE,
        percentage: parseFloat(((creCases / totalTestedForCRE) * 100).toFixed(1))
      });
    }
    
    // Pattern 4: Multi-drug resistant P. aeruginosa
    const mdrPaCases = rows.filter(row => 
      row.ORGANISM === 'pae' && 
      [
        isResistant(row['CAZ ND30'], 'CAZ ND30'),
        isResistant(row['IPM ND10'], 'IPM ND10'),
        isResistant(row['CIP ND5'], 'CIP ND5'),
        isResistant(row['GEN ND10'], 'GEN ND10')
      ].filter(Boolean).length >= 3 // Resistant to 3+ drug classes
    ).length;
    
    const totalPaTested = rows.filter(row => 
      row.ORGANISM === 'pae' && 
      (row['CAZ ND30'] !== undefined || row['IPM ND10'] !== undefined || 
       row['CIP ND5'] !== undefined || row['GEN ND10'] !== undefined)
    ).length;
    
    if (totalPaTested > 0) {
      patterns.push({
        pattern: 'MDR P. aeruginosa',
        resistant: mdrPaCases,
        total: totalPaTested,
        percentage: parseFloat(((mdrPaCases / totalPaTested) * 100).toFixed(1))
      });
    }
    
    // Pattern 5: Fluoroquinolone-resistant E. coli
    const fqResistantEcoli = rows.filter(row => 
      row.ORGANISM === 'eco' && 
      isResistant(row['CIP ND5'], 'CIP ND5') &&
      row['CIP ND5'] !== undefined
    ).length;
    
    const totalEcoliTestedForFQ = rows.filter(row => 
      row.ORGANISM === 'eco' && row['CIP ND5'] !== undefined
    ).length;
    
    if (totalEcoliTestedForFQ > 0) {
      patterns.push({
        pattern: 'FQ-R E. coli',
        resistant: fqResistantEcoli,
        total: totalEcoliTestedForFQ,
        percentage: parseFloat(((fqResistantEcoli / totalEcoliTestedForFQ) * 100).toFixed(1))
      });
    }
    
    // Pattern 6: MDR Acinetobacter
    const mdrAcinetobacterCases = rows.filter(row => 
      (row.ORGANISM === 'ac-' || row.ORGANISM === 'abc') && 
      [
        isResistant(row['CAZ ND30'], 'CAZ ND30'),
        isResistant(row['IPM ND10'], 'IPM ND10'),
        isResistant(row['CIP ND5'], 'CIP ND5'),
        isResistant(row['GEN ND10'], 'GEN ND10')
      ].filter(Boolean).length >= 3
    ).length;
    
    const totalAcinetobacterTested = rows.filter(row => 
      (row.ORGANISM === 'ac-' || row.ORGANISM === 'abc') && 
      (row['CAZ ND30'] !== undefined || row['IPM ND10'] !== undefined || 
       row['CIP ND5'] !== undefined || row['GEN ND10'] !== undefined)
    ).length;
    
    if (totalAcinetobacterTested > 0) {
      patterns.push({
        pattern: 'MDR Acinetobacter',
        resistant: mdrAcinetobacterCases,
        total: totalAcinetobacterTested,
        percentage: parseFloat(((mdrAcinetobacterCases / totalAcinetobacterTested) * 100).toFixed(1))
      });
    }
    
    // Sort by percentage descending
    return patterns.sort((a, b) => b.percentage - a.percentage);
  };
  
  const fetchResistanceData = async (attempt: number = 0): Promise<void> => {
    try {
      setLoading(true);
      setError(null);
      setRetryAttempt(attempt);
      
      console.log('Fetching AMR data for resistance patterns... (attempt', attempt + 1, ')');
      
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview');
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data: AMRData = await response.json();
      console.log('AMR data received for resistance patterns:', data);
      
      if (!data.success || !data.data || !data.data.rows) {
        throw new Error('Invalid data format from API');
      }

      const rows = data.data.rows;
      
      // Calculate resistance patterns dynamically
      const patterns = getResistancePatterns(rows);
      console.log('Calculated resistance patterns:', patterns);
      
      setResistancePatterns(patterns);
      
    } catch (err) {
      console.error('Error fetching resistance patterns:', err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error occurred';
      setError(errorMessage);
      
      // Retry logic with exponential backoff
      if (attempt < 2) {
        const retryDelay = Math.pow(2, attempt) * 1000;
        setTimeout(() => fetchResistanceData(attempt + 1), retryDelay);
        return;
      }
      
      // Fallback data based on common resistance patterns
      setResistancePatterns([
        { pattern: 'ESBL Producers', resistant: 450, total: 1200, percentage: 37.5 },
        { pattern: 'MRSA', resistant: 180, total: 450, percentage: 40.0 },
        { pattern: 'CRE', resistant: 45, total: 600, percentage: 7.5 },
        { pattern: 'MDR P. aeruginosa', resistant: 75, total: 300, percentage: 25.0 },
        { pattern: 'FQ-R E. coli', resistant: 320, total: 800, percentage: 40.0 }
      ]);
    } finally {
      setLoading(false);
    }
  };
  
  useEffect(() => {
    fetchResistanceData(0);
  }, []);

  const getResistanceColor = (percentage: number): string => {
    if (percentage >= 40) return 'text-red-600';
    if (percentage >= 20) return 'text-yellow-600';
    return 'text-green-600';
  };

  const getResistanceStatus = (percentage: number): string => {
    if (percentage >= 40) return 'High';
    if (percentage >= 20) return 'Moderate';
    return 'Low';
  };

  const getResistanceColorHex = (percentage: number): string => {
    if (percentage >= 40) return '#dc2626';
    if (percentage >= 20) return '#eab308';
    return '#16a34a';
  };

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
            onClick={() => fetchResistanceData(0)}
            className="flex items-center gap-1 px-3 py-1 bg-blue-500 text-white text-xs rounded hover:bg-blue-600 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {!loading && !error && resistancePatterns.length === 0 && (
        <div className="flex items-center justify-center py-8 text-gray-500 text-sm">
          No resistance patterns found
        </div>
      )}

      {!loading && !error && resistancePatterns.length > 0 && resistancePatterns.slice(0, 5).map((item, index) => (
        <div key={index} className="flex items-center justify-between bg-muted/30 rounded-lg px-[12px] mt-[0px] mr-[0px] mb-[10px] ml-[0px] py-[5px]">
          <div className="flex items-center gap-3">
            <div 
              className="w-4 h-4 rounded-full" 
              style={{ backgroundColor: getResistanceColorHex(item.percentage) }}
            />
            <div>
              <span className="text-sm font-medium text-[13px]">{item.pattern}</span>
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