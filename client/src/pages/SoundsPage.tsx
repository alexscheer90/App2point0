import { MAC_NAVY, MAC_GREEN, MAC_GRAY } from "../theme/brand";
import PageHero from "../components/PageHero";
import LogoPlate from "@/components/LogoPlate";
import { readableText } from "../lib/colorContrast";
import React, { useState } from 'react';
import { useMacSchools } from '../hooks/useSchool';
import { useFavoriteSchoolOption } from '../hooks/useFavoriteSchool';
import { useSchoolSounds } from '../hooks/useSchoolSounds';
import SchoolSoundCard from '../components/SchoolSoundCard';
import { Skeleton } from '@/components/ui/skeleton';
import { Music, SearchIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SchoolSound } from '@shared/schema';
import { usePersistentState } from '../hooks/usePersistentState';

// MAC colors

const SoundsPage = () => {
  const { data: schools, isLoading: isSchoolsLoading } = useMacSchools();
  const [selectedSchool, setSelectedSchool] = useFavoriteSchoolOption();
  const [soundType, setSoundType] = usePersistentState<string>("sounds:type", "all");
  const [searchTerm, setSearchTerm] = usePersistentState('sounds:search', '');
  
  const { data: sounds, isLoading: isSoundsLoading } = useSchoolSounds(selectedSchool || "");
  const isLoading = isSchoolsLoading || isSoundsLoading;

  if (isSchoolsLoading || !schools) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-10 w-full mb-4" />
        <Skeleton className="h-12 w-full mb-4" />
        <Skeleton className="h-40 w-full mb-3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  // Filter sounds based on type and search term
  const filteredSounds = sounds?.filter(sound => {
    const matchesType = soundType === "all" || sound.type === soundType;
    const term = searchTerm.toLowerCase();
    const matchesSearch = term === '' ||
      sound.title.toLowerCase().includes(term) ||
      (sound.description && sound.description.toLowerCase().includes(term)) ||
      (sound.lyrics && sound.lyrics.toLowerCase().includes(term));

    return matchesType && matchesSearch;
  }) || [];

  // Group sounds by school for "all" view
  type SchoolSounds = {
    school: typeof schools[0];
    sounds: SchoolSound[];
  };
  
  const soundsBySchool: Record<string, SchoolSounds> = {};
  
  if (!selectedSchool && sounds) {
    // Only include non-affiliate schools
    schools.filter(school => !school.affiliate).forEach(school => {
      const schoolSounds = sounds.filter(s => s.schoolId === school.id);
      
      const filteredSchoolSounds = schoolSounds.filter(sound => {
        const matchesType = soundType === "all" || sound.type === soundType;
        const term = searchTerm.toLowerCase();
        const matchesSearch = term === '' ||
          sound.title.toLowerCase().includes(term) ||
          (sound.description && sound.description.toLowerCase().includes(term)) ||
          (sound.lyrics && sound.lyrics.toLowerCase().includes(term));
        
        return matchesType && matchesSearch;
      });
      
      if (filteredSchoolSounds.length > 0) {
        soundsBySchool[school.id] = {
          school,
          sounds: filteredSchoolSounds
        };
      }
    });
  }

  return (
    <div className="pb-6">
      <PageHero
        kicker="Fight songs & anthems"
        title="School Songs"
        watermark="SONGS"
      />
      <div className="p-4">
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <Input
            type="text"
            placeholder="Search songs or lyrics..."
            aria-label="Search school songs and lyrics"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        
        <div className="flex gap-3">
          <Select 
            value={selectedSchool || "all"} 
            onValueChange={(value) => setSelectedSchool(value === "all" ? null : value)}
          >
            <SelectTrigger className="w-full sm:w-[180px]" aria-label="Filter by school" style={{ backgroundColor: "white", borderColor: MAC_NAVY }}>
              <SelectValue placeholder="Select a school" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All MAC Schools</SelectItem>
              {schools.filter(school => !school.affiliate).map(school => (
                <SelectItem key={school.id} value={school.id}>
                  <div className="flex items-center">
                    {school.logoUrl && (
                      <LogoPlate
                        size="xs"
                        src={school.logoUrl}
                        teamName={school.name}
                        alt={`${school.name} logo`}
                        className="mr-2"
                      />
                    )}
                    {school.name}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          <Select value={soundType} onValueChange={setSoundType}>
            <SelectTrigger className="w-full sm:w-[140px]" aria-label="Filter by song type" style={{ backgroundColor: "white", borderColor: MAC_NAVY }}>
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="fight_song">Fight Songs</SelectItem>
              <SelectItem value="alma_mater">Alma Maters</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <>
          <Skeleton className="h-40 w-full mb-3" />
          <Skeleton className="h-40 w-full mb-3" />
        </>
      ) : selectedSchool ? (
        // Single school view
        <div className="space-y-6">
          {filteredSounds.length > 0 ? (
            <div className="space-y-4">
              {(soundType === "all" || soundType === "fight_song") && 
                filteredSounds.filter(sound => sound.type === "fight_song").length > 0 && (
                <div>
                  <h3 className="font-semibold mb-2 text-lg flex items-center">
                    <Music className="h-4 w-4 mr-2 text-amber-500" />
                    Fight Songs
                  </h3>
                  <div className="space-y-3">
                    {filteredSounds
                      .filter(sound => sound.type === "fight_song")
                      .map(sound => (
                        <SchoolSoundCard key={sound.id} sound={sound} />
                      ))}
                  </div>
                </div>
              )}
              
              {(soundType === "all" || soundType === "alma_mater") && 
                filteredSounds.filter(sound => sound.type === "alma_mater").length > 0 && (
                <div>
                  <h3 className="font-semibold mb-2 text-lg flex items-center">
                    <Music className="h-4 w-4 mr-2 text-blue-500" />
                    Alma Maters
                  </h3>
                  <div className="space-y-3">
                    {filteredSounds
                      .filter(sound => sound.type === "alma_mater")
                      .map(sound => (
                        <SchoolSoundCard key={sound.id} sound={sound} />
                      ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200">
              <p className="text-muted-foreground">No school songs found matching your criteria.</p>
            </div>
          )}
        </div>
      ) : (
        // All schools view
        <div className="space-y-8">
          {Object.keys(soundsBySchool).length > 0 ? (
            Object.entries(soundsBySchool).map(([schoolId, { school, sounds }]) => (
              <div key={schoolId} className="space-y-4">
                <h2 className="text-xl font-semibold">
                  <div className="flex items-center">
                    {school.logoUrl ? (
                      <LogoPlate
                        size="sm"
                        src={school.logoUrl}
                        teamName={school.name}
                        alt={`${school.name} logo`}
                        className="mr-2"
                      />
                    ) : (
                      <div 
                        className="w-8 h-8 mr-2 rounded-full flex items-center justify-center" 
                        style={{ backgroundColor: school.primaryColor }}
                      >
                        <span
                          className="text-sm font-bold"
                          style={{ color: readableText(school.primaryColor, school.secondaryColor) }}
                        >
                          {school.shortName.charAt(0)}
                        </span>
                      </div>
                    )}
                    {school.name} {school.mascot}
                  </div>
                </h2>
                
                <div className="space-y-3 ml-2">
                  {sounds.map(sound => (
                    <SchoolSoundCard key={sound.id} sound={sound} />
                  ))}
                </div>
              </div>
            ))
          ) : (
            <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200">
              <p className="text-muted-foreground">No school songs found matching your criteria.</p>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
};

export default SoundsPage;