import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import React, { useMemo, useState } from 'react';
import { useMacSchools } from '../hooks/useSchool';
import { useLocalEats } from '../hooks/useLocalEats';
import { Skeleton } from '@/components/ui/skeleton';
import { Search, MapPin, ChevronDown, Star, ExternalLink, Utensils } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LocalEats } from '@shared/schema';

// MAC colors

const LocalEatsPage = () => {
  const { data: schools, isLoading: isSchoolsLoading } = useMacSchools();
  const [priceFilter, setPriceFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState('');
  // One city open at a time, the way an accordion works.
  const [openSchoolId, setOpenSchoolId] = useState<string | null>(null);
  // One place inside the open city, shown with its full details.
  const [openRestaurantId, setOpenRestaurantId] = useState<string | null>(null);

  const { data: restaurants, isLoading: isRestaurantsLoading } = useLocalEats("");
  const isLoading = isSchoolsLoading || isRestaurantsLoading;

  const term = searchTerm.trim().toLowerCase();

  const matchesFilters = (restaurant: LocalEats) => {
    const matchesPrice = priceFilter === "all" || restaurant.priceRange === priceFilter;
    const matchesSearch =
      term === '' ||
      restaurant.name.toLowerCase().includes(term) ||
      restaurant.description.toLowerCase().includes(term) ||
      restaurant.cuisine.toLowerCase().includes(term);
    return matchesPrice && matchesSearch;
  };

  // One entry per MAC city that has at least one place to eat.
  const cities = useMemo(() => {
    if (!schools || !restaurants) return [];
    return schools
      .filter((school) => !school.affiliate)
      .map((school) => ({
        school,
        places: restaurants.filter(
          (restaurant) => restaurant.schoolId === school.id && matchesFilters(restaurant),
        ),
      }))
      .filter((entry) => entry.places.length > 0)
      .sort((a, b) => a.school.name.localeCompare(b.school.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schools, restaurants, priceFilter, term]);

  if (isSchoolsLoading || !schools) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-10 w-full mb-4" />
        <Skeleton className="h-12 w-full mb-4" />
        <Skeleton className="h-48 w-full mb-3" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const toggleCity = (schoolId: string) => {
    setOpenRestaurantId(null);
    setOpenSchoolId((current) => (current === schoolId ? null : schoolId));
  };

  return (
    <div className="py-4 page-enter">
      <div className="px-4">
        <h1 className="text-2xl font-bold mb-4">
          <span style={{ color: MAC_GREEN }}>Local</span>{" "}
          <span style={{ color: MAC_NAVY }}>Eats</span>
        </h1>

        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-gray-400" />
            <Input
              type="text"
              placeholder="Search restaurants or cuisine..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>

          <Select value={priceFilter} onValueChange={setPriceFilter}>
            <SelectTrigger className="w-full sm:w-[130px]" style={{ backgroundColor: "white", borderColor: MAC_NAVY }}>
              <SelectValue placeholder="All Prices" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Prices</SelectItem>
              <SelectItem value="$">$</SelectItem>
              <SelectItem value="$$">$$</SelectItem>
              <SelectItem value="$$$">$$$</SelectItem>
              <SelectItem value="$$$$">$$$$</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between px-4 pb-1">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">City</span>
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Places</span>
        </div>

        {isLoading ? (
          <>
            <Skeleton className="h-14 w-full mb-2" />
            <Skeleton className="h-14 w-full mb-2" />
            <Skeleton className="h-14 w-full" />
          </>
        ) : cities.length === 0 ? (
          <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200">
            <p className="text-muted-foreground">No restaurants found matching your criteria.</p>
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow-md overflow-hidden border border-gray-200 divide-y divide-gray-200">
            {cities.map(({ school, places }) => {
              const isOpen = openSchoolId === school.id;
              return (
                <div key={school.id}>
                  <button
                    onClick={() => toggleCity(school.id)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 border-l-4"
                    style={{ borderLeftColor: school.primaryColor }}
                    aria-expanded={isOpen}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {school.logoUrl ? (
                        <img src={school.logoUrl} alt="" className="w-7 h-7 object-contain shrink-0" />
                      ) : (
                        <div
                          className="w-7 h-7 rounded-full shrink-0"
                          style={{ backgroundColor: school.primaryColor }}
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-gray-900 truncate">
                          {school.name}
                        </div>
                        <div className="text-xs text-muted-foreground flex items-center">
                          <MapPin className="h-3 w-3 mr-1" />
                          {school.city}, {school.state}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-muted-foreground">
                        {places.length} {places.length === 1 ? "place" : "places"}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-gray-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                      />
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-3">
                      {places.map((place) => {
                        const isOpenPlace = openRestaurantId === place.id;
                        return (
                          <div
                            key={place.id}
                            className="mb-2 rounded-lg border border-gray-200 bg-white overflow-hidden"
                          >
                            <button
                              onClick={() =>
                                setOpenRestaurantId((current) => (current === place.id ? null : place.id))
                              }
                              className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-gray-50"
                              aria-expanded={isOpenPlace}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-sm text-gray-900 truncate">
                                    {place.name}
                                  </span>
                                  {place.priceRange && (
                                    <span className="text-xs text-muted-foreground shrink-0">{place.priceRange}</span>
                                  )}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                  <Badge variant="outline" className="text-[10px] py-0">
                                    {place.cuisine}
                                  </Badge>
                                  {place.rating && (
                                    <span className="flex items-center text-amber-500">
                                      <Star className="h-3 w-3 fill-amber-500 mr-0.5" />
                                      {place.rating.toFixed(1)}
                                    </span>
                                  )}
                                  {place.distanceFromCampus && (
                                    <span className="flex items-center">
                                      <MapPin className="h-3 w-3 mr-0.5" />
                                      {place.distanceFromCampus}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <ChevronDown
                                className={`h-4 w-4 text-gray-400 shrink-0 transition-transform ${
                                  isOpenPlace ? "rotate-180" : ""
                                }`}
                              />
                            </button>

                            {isOpenPlace && (
                              <div className="border-t border-gray-100 px-3 py-2 bg-gray-50">
                                <p className="text-sm text-muted-foreground">{place.description}</p>
                                {place.address && (
                                  <div className="mt-2 text-xs text-muted-foreground flex items-start">
                                    <MapPin className="h-3 w-3 mr-1 mt-0.5 flex-shrink-0" />
                                    <span>{place.address}</span>
                                  </div>
                                )}
                                {place.websiteUrl && (
                                  <a
                                    href={place.websiteUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-macnavy hover:underline"
                                  >
                                    Visit website
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <p className="mt-3 mb-1 text-xs text-muted-foreground flex items-center">
          <Utensils className="h-3 w-3 mr-1" />
          Tap a city, then a place, to see more information.
        </p>
      </div>
    </div>
  );
};

export default LocalEatsPage;
