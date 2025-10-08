import image_492ad16eb6072aa5f9b5a0e930b78d688bbc540c from "figma:asset/492ad16eb6072aa5f9b5a0e930b78d688bbc540c.png";
import React, { useState } from "react";
import { Wifi, WifiOff, Loader2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./components/ui/tooltip";
import { AMR_Human } from "./components/AMR_Human";
import { Navigation } from "./components/Navigation";
import { SummaryCards } from "./components/SummaryCards";
import { AmcDashboard } from "./components/AmcDashboard";
import { AmuDashboard } from "./components/AmuDashboard";
import { AMU_Human_Timeline } from "./components/AMU_Human_Timeline";
import { SidebarProvider } from "./components/ui/sidebar";
import { ImageWithFallback } from "./components/figma/ImageWithFallback";
import { StandaloneFilterDemo } from "./components/StandaloneFilterDemo";
import { CapeCoastDemo } from "./components/CapeCoastDemo";
import { AMR_Human_Resistance_Priority } from "./components/AMR_Human_Resistance_Priority";
import { AntibioticDistributionAnalysis } from "./components/AntibioticDistributionAnalysis";
import { AMR_Human_Overview_Heat } from "./components/AMR_Human_Overview_Heat";
import { AMR_Human_Sparkline2 } from "./components/AMR_Human_Sparkline2";
import { AMR_SIR_DonutChart } from "./components/AMR_SIR_DonutChart";
import { AMR_SIR_ProfileChart } from "./components/AMR_SIR_ProfileChart";
import { projectId, publicAnonKey } from './utils/supabase/info';
const gassLogo = image_492ad16eb6072aa5f9b5a0e930b78d688bbc540c;

export default function App() {
  const [activeDashboard, setActiveDashboard] =
    useState("amr");
  const [lastUpdated, setLastUpdated] = React.useState<string>('Loading...');
  const [serverStatus, setServerStatus] = React.useState<'connecting' | 'online' | 'offline'>('connecting');

  // Fallback timeout to prevent infinite loading state
  React.useEffect(() => {
    const fallbackTimeout = setTimeout(() => {
      if (serverStatus === 'connecting') {
        console.warn('Fallback: Setting server to offline after 45 seconds');
        setServerStatus('offline');
        setLastUpdated('Server unavailable');
      }
    }, 45000); // 45 second fallback

    return () => clearTimeout(fallbackTimeout);
  }, [serverStatus]);

  const getDashboardTitle = () => {
    switch (activeDashboard) {
      case "amc":
        return "Antimicrobial Consumption Dashboard";
      case "amu-human":
        return "Antimicrobial Use Dashboard - Human Health";
      case "amu-animal":
        return "Antimicrobial Use Dashboard - Animal Health";
      case "amu":
        return "Antimicrobial Usage Dashboard";
      case "filter-demo":
        return "Standalone Filter Component Demo";
      case "cape-coast-demo":
        return "Cape Coast Teaching Hospital Quality Demo";
      case "resistance-priority":
        return "AMR Resistance Priority Dashboard";
      case "antibiotic-distribution":
        return "Antibiotic Distribution Analysis";
      case "sir-donut":
        return "S/I/R Distribution - Donut Chart Demo";
      case "sir-profile":
        return "S/I/R Distribution - Profile Analysis";
      default:
        return "Antimicrobial Resistance Dashboard";
    }
  };

  const getSectorInfo = () => {
    switch (activeDashboard) {
      case "amc":
        return "Sector: Human Health";
      case "amu-human":
        return "Sector: Human Health";
      case "amu-animal":
        return "Sector: Animal Health";
      case "amu":
        return "Sector: Healthcare Usage";
      default:
        return "Sector: Human Health";
    }
  };

  // Fetch last updated timestamp on component mount
  React.useEffect(() => {
    const fetchLastUpdated = async () => {
      try {
        setServerStatus('connecting');
        console.log('Fetching last updated timestamp...');
        console.log('Project ID:', projectId);
        console.log('Public Anon Key (first 10 chars):', publicAnonKey?.substring(0, 10) + '...');
        
        const url = `https://${projectId}.supabase.co/functions/v1/make-server-2267887d/amu-last-updated`;
        console.log('Request URL:', url);
        
        // Create an AbortController for request timeout
        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
          console.warn('Request timeout after 30 seconds');
          controller.abort();
        }, 30000); // 30 second timeout
        
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json'
          },
          signal: controller.signal
        });
        
        clearTimeout(timeoutId); // Clear timeout since request completed
        
        console.log('Response status:', response.status);
        console.log('Response headers:', Object.fromEntries(response.headers.entries()));
        
        if (response.ok) {
          const data = await response.json();
          console.log('Response data:', data);
          
          if (data.success && data.lastUpdated) {
            const timestamp = new Date(data.lastUpdated);
            const formattedTime = timestamp.toLocaleString('en-US', {
              month: 'numeric',
              day: 'numeric', 
              year: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
              second: '2-digit',
              hour12: true
            });
            setLastUpdated(formattedTime);
            setServerStatus('online');
            console.log('Successfully set timestamp:', formattedTime);
          } else {
            console.log('No valid timestamp in response:', data);
            setLastUpdated(data.message || 'Data not available');
            setServerStatus('online'); // Server responded but no data
          }
        } else {
          const errorText = await response.text();
          console.error('HTTP Error Response:', {
            status: response.status,
            statusText: response.statusText,
            body: errorText
          });
          setLastUpdated(`Error: ${response.status}`);
          setServerStatus('offline');
        }
      } catch (error) {
        if (error.name === 'AbortError') {
          console.error('Request was aborted due to timeout (30s)');
          setLastUpdated('Request timeout (30s)');
        } else {
          console.error('Network/Fetch Error:', error);
          console.error('Error type:', error.constructor.name);
          console.error('Error message:', error.message);
          setLastUpdated('Connection failed');
        }
        setServerStatus('offline');
      }
    };
    
    fetchLastUpdated();
  }, []);
  return (
    <TooltipProvider>
      <SidebarProvider>
        <div className="min-h-screen flex bg-background">
          <Navigation
            activeDashboard={activeDashboard}
            setActiveDashboard={setActiveDashboard}
          />

          <main className="flex-1 p-6">
            <div className="w-full max-w-none">
              <div className="flex items-start justify-between mb-6">
                <div className="text-left flex-1">
                  <h1 className="mb-2 text-[20px] font-bold">
                    {getDashboardTitle()}
                  </h1>
                  <p className="text-[rgba(108,108,121,1)] text-[13px] font-bold font-normal flex items-center gap-2">
                    {serverStatus === 'connecting' && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Loader2 className="h-3 w-3 animate-spin text-yellow-500 cursor-help" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Connecting to server...</p>
                        </TooltipContent>
                      </Tooltip>
                    )}
                    {serverStatus === 'online' && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Wifi className="h-3 w-3 text-green-500 cursor-help" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Server online - Data is current</p>
                        </TooltipContent>
                      </Tooltip>
                    )}
                    {serverStatus === 'offline' && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <WifiOff className="h-3 w-3 text-red-500 cursor-help" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Server offline - Data may be outdated</p>
                        </TooltipContent>
                      </Tooltip>
                    )}
                    Last updated: {lastUpdated}
                  </p>
                </div>
                <div className="flex-shrink-0 ml-8">
                  <ImageWithFallback
                    src={gassLogo}
                    alt="Ghana Antimicrobial Surveillance System (GASS)"
                    className="h-14 w-14 object-contain"
                  />
                </div>
              </div>

            {/* Conditional Dashboard Rendering */}
            {activeDashboard === "amr" && (
              <>
                <SummaryCards />
                <AMR_Human />
              </>
            )}

            {activeDashboard === "amc" && <AmcDashboard />}

            {(activeDashboard === "amu" ||
              activeDashboard === "amu-human") && (
              <AmuDashboard />
            )}

            {activeDashboard === "amu-animal" && (
              <div className="space-y-6">
                <div className="text-center py-16">
                  <h3 className="text-lg font-medium text-gray-900 mb-2">
                    Animal Health AMU Dashboard
                  </h3>
                  <p className="text-gray-600">
                    Animal health antimicrobial usage data and
                    analytics will be displayed here.
                  </p>
                  <p className="text-gray-500 text-sm mt-2">
                    Feature coming soon...
                  </p>
                </div>
              </div>
            )}

            {activeDashboard === "filter-demo" && <StandaloneFilterDemo />}

            {activeDashboard === "cape-coast-demo" && <CapeCoastDemo />}

            {activeDashboard === "resistance-priority" && <AMR_Human_Resistance_Priority />}

            {activeDashboard === "antibiotic-distribution" && <AntibioticDistributionAnalysis />}

            {activeDashboard === "sir-donut" && <AMR_SIR_DonutChart />}

            {activeDashboard === "sir-profile" && <AMR_SIR_ProfileChart />}
          </div>
        </main>
      </div>
    </SidebarProvider>
    </TooltipProvider>
  );
}