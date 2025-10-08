import React, { useState, useEffect } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Download, Shield, AlertTriangle } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';
import { projectId, publicAnonKey } from '../utils/supabase/info';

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

export function MDRBacteriaIntegrated({ activeFilters }: MDRBacteriaIntegratedProps) {
  const [viewType, setViewType] = useState<'all' | 'resistant'>('all');

  const viewTypeOptions = [
    { value: 'all', label: 'All Isolates' },
    { value: 'resistant', label: 'Resistant Isolates' }
  ];
  const [allIsolatesData, setAllIsolatesData] = useState<MDRAllIsolatesDataResponse | null>(null);
  const [resistantData, setResistantData] = useState<MDRResistantDataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAllIsolatesData = async () => {
    try {
      console.log('Fetching MDR bacteria all isolates data');
      
      // Build query parameters
      const params = new URLSearchParams();
      activeFilters.forEach(filter => {
        params.append(filter.column, filter.value);
      });

      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-2267887d/mdr-bacteria-all-isolates?${params.toString()}`,
        {
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      console.log('MDR bacteria all isolates response:', result);

      if (result.success && result.data) {
        setAllIsolatesData(result.data);
      } else {
        throw new Error(result.error || 'No MDR all isolates data received');
      }
    } catch (err) {
      console.error('Error fetching MDR all isolates data:', err);
      throw err;
    }
  };

  const fetchResistantData = async () => {
    try {
      console.log('Fetching MDR bacteria resistant isolates data');
      
      // Build query parameters
      const params = new URLSearchParams();
      activeFilters.forEach(filter => {
        params.append(filter.column, filter.value);
      });

      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-2267887d/mdr-bacteria-resistant-isolates?${params.toString()}`,
        {
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      console.log('MDR bacteria resistant isolates response:', result);

      if (result.success && result.data) {
        setResistantData(result.data);
      } else {
        throw new Error(result.error || 'No MDR resistant data received');
      }
    } catch (err) {
      console.error('Error fetching MDR resistant data:', err);
      throw err;
    }
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch both datasets
      await Promise.all([
        fetchAllIsolatesData(),
        fetchResistantData()
      ]);

    } catch (err) {
      console.error('Error fetching MDR bacteria data:', err);
      setError(`Failed to load MDR bacteria data: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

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
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
            <p className="text-red-700 text-sm">
              <strong>⚠️ Data Error:</strong> {error}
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
                Calculation: ((MDR_TF === TRUE) / (VALID_AST === TRUE)) × 100. 
                Includes organisms: S. aureus, E. coli, S. pneumoniae, K. pneumoniae, Enterobacter spp., E. faecium, E. faecalis.
              </>
            ) : (
              <>
                Calculation: ((MDR_TF === TRUE) / (ANY_R === TRUE)) × 100. 
                Shows MDR prevalence specifically among isolates with confirmed resistance to at least one antibiotic.
                Includes organisms: S. aureus, E. coli, S. pneumoniae, K. pneumoniae, Enterobacter spp., E. faecium, E. faecalis.
              </>
            )}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}