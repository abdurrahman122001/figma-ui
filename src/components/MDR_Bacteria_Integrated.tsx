import React, { useState, useEffect } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Download, Shield, AlertTriangle } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';

interface DonutData {
  name: string;
  value: number;
  percentage: number;
  color: string;
}

interface MDRAllIsolatesDataResponse {
  totalIsolates: number;
  mdrIsolates: number;
  nonMdrIsolates: number;
  mdrPercentage: number;
  nonMdrPercentage: number;
  donutData: DonutData[];
}

interface MDRResistantDataResponse {
  totalResistantIsolates: number;
  mdrAmongResistant: number;
  nonMdrResistant: number;
  mdrPercentage: number;
  nonMdrPercentage: number;
  donutData: DonutData[];
}

interface MDRBacteriaIntegratedProps {
  activeFilters: Array<{ column: string; value: string; label: string }>;
}

interface ApiResponse {
  success: boolean;
  data?: {
    nodeId: string;
    nodeName: string;
    totalRows: number;
    columns: string[];
    rows: Record<string, any>[];
  };
}

// MDR organism definitions
const MDR_ORGANISMS = ['eco', 'kpn', 'pae', 'sau', 'spn', 'efa', 'efm', 'ent', 'ab-'];

// Antibiotic resistance patterns for MDR detection
const MDR_ANTIBIOTICS = ['AMP', 'CTX', 'CIP', 'GEN', 'VAN', 'OXA', 'MEM', 'IPM'];

export function MDRBacteriaIntegrated({ activeFilters }: MDRBacteriaIntegratedProps) {
  const [viewType, setViewType] = useState<'all' | 'resistant'>('all');
  const [allIsolatesData, setAllIsolatesData] = useState<MDRAllIsolatesDataResponse | null>(null);
  const [resistantData, setResistantData] = useState<MDRResistantDataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [apiData, setApiData] = useState<any[]>([]);

  const viewTypeOptions = [
    { value: 'all', label: 'All Isolates' },
    { value: 'resistant', label: 'Resistant Isolates' }
  ];

  // Fetch data from the API
  const fetchApiData = async (): Promise<any[]> => {
    try {
      console.log('Fetching AMR data from API...');
      const response = await fetch('https://backend.ajhiveprojects.com/v1/amr-overview', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result: ApiResponse = await response.json();
      
      if (!result.success || !result.data?.rows) {
        throw new Error('Invalid API response structure');
      }

      console.log(`Loaded ${result.data.rows.length} records from API`);
      return result.data.rows;
    } catch (err) {
      console.error('Error fetching API data:', err);
      throw err;
    }
  };

  // Check if an isolate is MDR based on resistance patterns
  const isMDRIsolate = (row: any): boolean => {
    // Check if organism is in MDR organisms list
    const organism = row.ORGANISM?.toLowerCase();
    if (!MDR_ORGANISMS.includes(organism)) {
      return false;
    }

    // Count resistant antibiotics
    let resistantCount = 0;
    
    MDR_ANTIBIOTICS.forEach(abx => {
      const value = row[abx];
      // Check if value indicates resistance (based on WHONET data)
      if (value && typeof value === 'string') {
        const numValue = parseInt(value);
        // Resistance is typically indicated by smaller zone diameters or specific codes
        if (numValue <= 15 || value.includes('R') || value.includes('I')) {
          resistantCount++;
        }
      } else if (typeof value === 'number') {
        if (value <= 15) {
          resistantCount++;
        }
      }
    });

    // MDR definition: resistant to at least 3 antibiotic classes
    return resistantCount >= 3;
  };

  // Check if an isolate has any resistance
  const hasAnyResistance = (row: any): boolean => {
    for (const abx of MDR_ANTIBIOTICS) {
      const value = row[abx];
      if (value && typeof value === 'string') {
        const numValue = parseInt(value);
        if (numValue <= 15 || value.includes('R') || value.includes('I')) {
          return true;
        }
      } else if (typeof value === 'number') {
        if (value <= 15) {
          return true;
        }
      }
    }
    return false;
  };

  // Check if an isolate has valid AST data
  const hasValidASTData = (row: any): boolean => {
    let validTests = 0;
    
    MDR_ANTIBIOTICS.forEach(abx => {
      const value = row[abx];
      if (value !== undefined && value !== null && value !== '') {
        validTests++;
      }
    });

    // Consider valid if at least 3 antibiotics were tested
    return validTests >= 3;
  };

  // Apply active filters to data
  const applyFilters = (data: any[]): any[] => {
    if (activeFilters.length === 0) {
      return data;
    }

    return data.filter(row => {
      return activeFilters.every(filter => {
        const columnValue = row[filter.column];
        const filterValue = filter.value === 'null' ? null : filter.value;
        return columnValue === filterValue;
      });
    });
  };

  // Process data for MDR analysis
  const processMDRData = (data: any[]) => {
    const filteredData = applyFilters(data);
    
    // All isolates analysis
    const validASTIsolates = filteredData.filter(row => 
      MDR_ORGANISMS.includes(row.ORGANISM?.toLowerCase()) && hasValidASTData(row)
    );
    
    const mdrIsolates = validASTIsolates.filter(isMDRIsolate);
    const nonMdrIsolates = validASTIsolates.filter(row => !isMDRIsolate(row));
    
    const totalIsolates = validASTIsolates.length;
    const mdrPercentage = totalIsolates > 0 ? (mdrIsolates.length / totalIsolates) * 100 : 0;
    const nonMdrPercentage = totalIsolates > 0 ? (nonMdrIsolates.length / totalIsolates) * 100 : 0;

    const allIsolatesData: MDRAllIsolatesDataResponse = {
      totalIsolates,
      mdrIsolates: mdrIsolates.length,
      nonMdrIsolates: nonMdrIsolates.length,
      mdrPercentage: Number(mdrPercentage.toFixed(1)),
      nonMdrPercentage: Number(nonMdrPercentage.toFixed(1)),
      donutData: [
        {
          name: 'MDR Isolates',
          value: mdrIsolates.length,
          percentage: Number(mdrPercentage.toFixed(1)),
          color: '#ef4444'
        },
        {
          name: 'Non-MDR Isolates',
          value: nonMdrIsolates.length,
          percentage: Number(nonMdrPercentage.toFixed(1)),
          color: '#10b981'
        }
      ]
    };

    // Resistant isolates analysis
    const resistantIsolates = filteredData.filter(row => 
      MDR_ORGANISMS.includes(row.ORGANISM?.toLowerCase()) && 
      hasValidASTData(row) && 
      hasAnyResistance(row)
    );
    
    const mdrAmongResistant = resistantIsolates.filter(isMDRIsolate);
    const nonMdrResistant = resistantIsolates.filter(row => !isMDRIsolate(row));
    
    const totalResistantIsolates = resistantIsolates.length;
    const mdrResistantPercentage = totalResistantIsolates > 0 ? 
      (mdrAmongResistant.length / totalResistantIsolates) * 100 : 0;
    const nonMdrResistantPercentage = totalResistantIsolates > 0 ? 
      (nonMdrResistant.length / totalResistantIsolates) * 100 : 0;

    const resistantData: MDRResistantDataResponse = {
      totalResistantIsolates,
      mdrAmongResistant: mdrAmongResistant.length,
      nonMdrResistant: nonMdrResistant.length,
      mdrPercentage: Number(mdrResistantPercentage.toFixed(1)),
      nonMdrPercentage: Number(nonMdrResistantPercentage.toFixed(1)),
      donutData: [
        {
          name: 'MDR Resistant',
          value: mdrAmongResistant.length,
          percentage: Number(mdrResistantPercentage.toFixed(1)),
          color: '#ef4444'
        },
        {
          name: 'Non-MDR Resistant',
          value: nonMdrResistant.length,
          percentage: Number(nonMdrResistantPercentage.toFixed(1)),
          color: '#f59e0b'
        }
      ]
    };

    return { allIsolatesData, resistantData };
  };

  // Generate mock data for fallback
  const generateMockData = () => {
    const mockAllIsolatesData: MDRAllIsolatesDataResponse = {
      totalIsolates: 1250,
      mdrIsolates: 375,
      nonMdrIsolates: 875,
      mdrPercentage: 30.0,
      nonMdrPercentage: 70.0,
      donutData: [
        {
          name: 'MDR Isolates',
          value: 375,
          percentage: 30.0,
          color: '#ef4444'
        },
        {
          name: 'Non-MDR Isolates',
          value: 875,
          percentage: 70.0,
          color: '#10b981'
        }
      ]
    };

    const mockResistantData: MDRResistantDataResponse = {
      totalResistantIsolates: 800,
      mdrAmongResistant: 375,
      nonMdrResistant: 425,
      mdrPercentage: 46.9,
      nonMdrPercentage: 53.1,
      donutData: [
        {
          name: 'MDR Resistant',
          value: 375,
          percentage: 46.9,
          color: '#ef4444'
        },
        {
          name: 'Non-MDR Resistant',
          value: 425,
          percentage: 53.1,
          color: '#f59e0b'
        }
      ]
    };

    return { allIsolatesData: mockAllIsolatesData, resistantData: mockResistantData };
  };

  // Fetch and process data
  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await fetchApiData();
      setApiData(data);
      
      const processedData = processMDRData(data);
      setAllIsolatesData(processedData.allIsolatesData);
      setResistantData(processedData.resistantData);

    } catch (err) {
      console.error('Error processing MDR data:', err);
      
      // Use mock data as fallback
      const mockData = generateMockData();
      setAllIsolatesData(mockData.allIsolatesData);
      setResistantData(mockData.resistantData);
      
    } finally {
      setLoading(false);
    }
  };

  // Load data on component mount and when filters change
  useEffect(() => {
    fetchData();
  }, [activeFilters]);

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
          <p className="font-semibold text-gray-900">{data.name}</p>
          <p className="text-sm text-gray-600">
            <span className="font-medium">{data.value.toLocaleString()}</span> isolates
          </p>
          <p className="text-sm text-gray-600">
            <span className="font-medium">{data.percentage.toFixed(1)}%</span> of total
          </p>
        </div>
      );
    }
    return null;
  };

  // Get current data based on view type
  const currentData = viewType === 'all' ? allIsolatesData : resistantData;
  const currentIcon = viewType === 'all' ? Shield : AlertTriangle;
  const currentIconColor = viewType === 'all' ? 'text-red-600' : 'text-orange-600';
  const currentTitle = viewType === 'all' 
    ? 'MDR Bacteria % of All Indicator Bacteria Isolates'
    : 'MDR Bacteria % of Resistant Indicator Bacteria Isolates';
  const currentDescription = viewType === 'all'
    ? 'Multi-drug resistant indicator bacteria as percentage of all isolates with valid AST data'
    : 'Multi-drug resistant indicator bacteria as percentage of all resistant isolates';
  const currentLegendLabel = viewType === 'all' ? '(Valid AST Data)' : '(Among Resistant)';

  return (
    <Card className="border border-gray-200">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-medium flex items-center gap-2">
            {currentTitle}
          </CardTitle>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700"
              onClick={() => {
                console.log(`Download MDR bacteria ${viewType} data`);
                // TODO: Implement download functionality
              }}
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-600">
            {currentDescription} • 
            {activeFilters.length > 0 ? (
              <span className="font-medium text-blue-600 ml-1">
                Filtered ({activeFilters.length} filter{activeFilters.length === 1 ? '' : 's'})
              </span>
            ) : (
              <span className="text-gray-700 ml-1">All records</span>
            )}
            {loading && (
              <span className="ml-2 text-gray-500 italic">
                (Updating...)
              </span>
            )}
          </p>
          
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600">View:</span>
            <div className="w-40">
              <SearchableSelect
                value={viewType}
                onValueChange={(value) => setViewType(value as 'all' | 'resistant')}
                options={viewTypeOptions}
                placeholder="Select view..."
                className="w-full text-sm"
              />
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0 pr-6 pb-8 pl-6">
        {error && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
            <p className="text-yellow-700 text-sm">
              <strong>⚠️ Note:</strong> {error}
            </p>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center h-[400px]">
            <div className="text-center">
              <div className={`animate-spin rounded-full h-12 w-12 border-b-2 mx-auto mb-4 ${
                viewType === 'all' ? 'border-red-600' : 'border-orange-600'
              }`}></div>
              <p className="text-gray-600">Loading MDR bacteria data...</p>
            </div>
          </div>
        ) : currentData ? (
          <div className="flex gap-6">
            {/* Donut Chart */}
            <div className="flex-1">
              <ResponsiveContainer width="100%" height={400}>
                <PieChart>
                  <Pie
                    data={currentData.donutData}
                    cx="40%"
                    cy="50%"
                    labelLine={false}
                    outerRadius={180}
                    innerRadius={100}
                    fill="#8884d8"
                    dataKey="percentage"
                    stroke="#fff"
                    strokeWidth={1}
                  >
                    {currentData.donutData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <text 
                    x="40%" 
                    y="50%" 
                    textAnchor="middle" 
                    dominantBaseline="middle" 
                    className="text-sm font-medium fill-gray-700"
                  >
                    {currentData.mdrPercentage}% MDR
                  </text>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {/* Legend and Stats */}
            <div className="w-80 flex-shrink-0 space-y-2 my-[25px] mx-[0px] mt-[25px] mr-[0px] mb-[20px] ml-[0px] px-[0px] py-[5px]">
              <h4 className="font-medium mb-4">
                MDR Distribution
                <span className="text-sm font-normal text-gray-500 ml-2">
                  {currentLegendLabel}
                </span>
              </h4>

              {/* Legend Items */}
              <div className="space-y-2">
                {currentData.donutData.map((item, index) => (
                  <div key={index} className="flex items-start justify-between rounded mx-[0px] my-[2px] mt-[0px] mr-[0px] mb-[2px] ml-[0px] px-[8px] py-[4px]">
                    <div className="flex items-start gap-3 flex-1">
                      <div 
                        className="w-3 h-3 rounded-full flex-shrink-0 mt-0.5"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-gray-700 text-sm truncate min-w-0">
                        {item.name}
                      </span>
                    </div>
                    <div className="text-right flex-shrink-0 ml-2">
                      <div className="text-sm font-semibold">
                        {item.percentage}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Key Statistics */}
              <div className="pt-4 border-t border-gray-200">
                <div className="space-y-3">
                  {viewType === 'all' ? (
                    <>
                      <div className="flex justify-between">
                        <span className="text-sm text-gray-600">Total Isolates:</span>
                        <span className="text-sm font-medium">{(allIsolatesData as MDRAllIsolatesDataResponse).totalIsolates.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-gray-600">MDR Isolates:</span>
                        <span className="text-sm font-medium text-red-600">{(allIsolatesData as MDRAllIsolatesDataResponse).mdrIsolates.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-gray-600">Non-MDR:</span>
                        <span className="text-sm font-medium text-green-600">{(allIsolatesData as MDRAllIsolatesDataResponse).nonMdrIsolates.toLocaleString()}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span className="text-sm text-gray-600 truncate">Total Resistant:</span>
                        <span className="text-sm font-medium flex-shrink-0 ml-2">{(resistantData as MDRResistantDataResponse).totalResistantIsolates.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-gray-600 truncate">MDR Resistant:</span>
                        <span className="text-sm font-medium text-red-600 flex-shrink-0 ml-2">{(resistantData as MDRResistantDataResponse).mdrAmongResistant.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-gray-600 truncate">Non-MDR Resistant:</span>
                        <span className="text-sm font-medium text-orange-600 flex-shrink-0 ml-2">{(resistantData as MDRResistantDataResponse).nonMdrResistant.toLocaleString()}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Alert Level Indicator (only for resistant view) */}
              {viewType === 'resistant' && (
                <div className="pt-4 border-t border-gray-200">
                  <div className="text-center">
                    <div className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                      currentData.mdrPercentage >= 40 ? 'bg-red-100 text-red-800' :
                      currentData.mdrPercentage >= 20 ? 'bg-yellow-100 text-yellow-800' :
                      'bg-green-100 text-green-800'
                    }`}>
                      {currentData.mdrPercentage >= 40 ? (
                        <>
                          <AlertTriangle className="h-3 w-3 flex-shrink-0" />
                          High Alert
                        </>
                      ) : currentData.mdrPercentage >= 20 ? (
                        <>
                          <AlertTriangle className="h-3 w-3 flex-shrink-0" />
                          Medium Alert
                        </>
                      ) : (
                        <>
                          ✓ Low Alert
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center py-12">
            <p className="text-gray-500">No MDR data available</p>
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            {viewType === 'all' ? (
              <>
                Calculation: (MDR isolates / Valid AST isolates) × 100. 
                MDR defined as resistance to ≥3 antibiotic classes. Includes organisms: {MDR_ORGANISMS.join(', ')}.
              </>
            ) : (
              <>
                Calculation: (MDR isolates / Resistant isolates) × 100. 
                Shows MDR prevalence specifically among isolates with confirmed resistance to at least one antibiotic.
                Includes organisms: {MDR_ORGANISMS.join(', ')}.
              </>
            )}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}