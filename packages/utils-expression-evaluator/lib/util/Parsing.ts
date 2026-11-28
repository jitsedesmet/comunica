import type {
  IDateRepresentation,
  IDateTimeRepresentation,
  IDayTimeDurationRepresentation,
  IDurationRepresentation,
  ITimeRepresentation,
  ITimeZoneRepresentation,
  IYearMonthDurationRepresentation,
} from '@comunica/types';
import { simplifyDurationRepresentation } from './DateTimeHelpers';
import { isExpressionError, ParseError } from './Errors';
import { maximumDayInMonthFor } from './SpecAlgos';

/**
 * Parses float datatypes (double, float).
 *
 * All invalid lexical values return undefined.
 *
 * @param value the string to interpret as a number
 */
export function parseXSDFloat(value: string): number | undefined {
  const numb = Number(value);
  if (Number.isNaN(numb)) {
    if (value === 'NaN') {
      return Number.NaN;
    }
    if (value === 'INF' || value === '+INF') {
      return Number.POSITIVE_INFINITY;
    }
    if (value === '-INF') {
      return Number.NEGATIVE_INFINITY;
    }
    return undefined;
  }
  return numb;
}

/**
 * Parses decimal datatypes (decimal, int, byte, nonPositiveInteger, etc...).
 *
 * All other values, including NaN, INF, and floating point numbers all
 * return undefined;
 *
 * @param value the string to interpret as a number
 */
export function parseXSDDecimal(value: string): number | undefined {
  const numb = Number(value);
  return Number.isNaN(numb) ? undefined : numb;
}

/**
 * Parses an xsd:dateTime.
 * @param dateTimeStr The string to parse.
 * @return The dateTime, or a {@link ParseError} if the string is not a valid xsd:dateTime.
 */
export function parseDateTime(dateTimeStr: string): IDateTimeRepresentation | ParseError {
  // https://www.w3.org/TR/xmlschema-2/#dateTime
  const [ date, time ] = dateTimeStr.split('T');
  if (time === undefined) {
    return new ParseError(dateTimeStr, 'dateTime');
  }
  const parsedDate = parseDate(date);
  if (isExpressionError(parsedDate)) {
    return new ParseError(dateTimeStr, 'dateTime');
  }
  const parsedTime = parseTimeAllowingHour24(time);
  if (isExpressionError(parsedTime)) {
    return new ParseError(dateTimeStr, 'dateTime');
  }
  return { ...parsedDate, ...parsedTime };
}

function parseTimeZone(timeZoneStr: string): Partial<ITimeZoneRepresentation> {
  // https://www.w3.org/TR/xmlschema-2/#dateTime-timezones
  if (timeZoneStr === '') {
    return { zoneHours: undefined, zoneMinutes: undefined };
  }
  if (timeZoneStr === 'Z') {
    return { zoneHours: 0, zoneMinutes: 0 };
  }
  const timeZoneStrings = timeZoneStr.replaceAll(/^([+|-])(\d\d):(\d\d)$/gu, '$11!$2!$3').split('!');
  const timeZone = timeZoneStrings.map(Number);
  return {
    zoneHours: timeZone[0] * timeZone[1],
    zoneMinutes: timeZone[0] * timeZone[2],
  };
}

/**
 * Parses an xsd:date.
 * @param dateStr The string to parse.
 * @return The date, or a {@link ParseError} if the string is not a valid xsd:date.
 */
export function parseDate(dateStr: string): IDateRepresentation | ParseError {
  // https://www.w3.org/TR/xmlschema-2/#date-lexical-representation
  const formatted = dateStr.replaceAll(
    /^(-)?([123456789]*\d{4})-(\d\d)-(\d\d)(Z|([+-]\d\d:\d\d))?$/gu,
    '$11!$2!$3!$4!$5',
  );
  if (formatted === dateStr) {
    return new ParseError(dateStr, 'date');
  }
  const dateStrings = formatted.split('!');
  const date = dateStrings.slice(0, -1).map(Number);

  const res = {
    year: date[0] * date[1],
    month: date[2],
    day: date[3],
    ...parseTimeZone(dateStrings[4]),
  };
  if (!(res.month >= 1 && res.month <= 12) || !(res.day >= 1 && res.day <= maximumDayInMonthFor(res.year, res.month))) {
    return new ParseError(dateStr, 'date');
  }
  return res;
}

/**
 * Parses an xsd:time, keeping 24:00:00 so a dateTime can roll it over to the next day.
 * @param timeStr The string to parse.
 * @return The time, or a {@link ParseError} if the string is not a valid xsd:time.
 */
function parseTimeAllowingHour24(timeStr: string): ITimeRepresentation | ParseError {
  // https://www.w3.org/TR/xmlschema-2/#time-lexical-repr
  const formatted = timeStr.replaceAll(/^(\d\d):(\d\d):(\d\d(\.\d+)?)(Z|([+-]\d\d:\d\d))?$/gu, '$1!$2!$3!$5');
  if (formatted === timeStr) {
    return new ParseError(timeStr, 'time');
  }
  const timeStrings = formatted.split('!');
  const time = timeStrings.slice(0, -1).map(Number);

  const res = {
    hours: time[0],
    minutes: time[1],
    seconds: time[2],
    ...parseTimeZone(timeStrings[3]),
  };

  if (res.seconds >= 60 || res.minutes >= 60 || res.hours > 24 ||
    (res.hours === 24 && (res.minutes !== 0 || res.seconds !== 0))) {
    return new ParseError(timeStr, 'time');
  }
  return res;
}

/**
 * Parses an xsd:time.
 * @param timeStr The string to parse.
 * @return The time, or a {@link ParseError} if the string is not a valid xsd:time.
 */
export function parseTime(timeStr: string): ITimeRepresentation | ParseError {
  const res = parseTimeAllowingHour24(timeStr);
  if (!isExpressionError(res)) {
    res.hours %= 24;
  }
  return res;
}

/**
 * Parses an xsd:duration.
 * @param durationStr The string to parse.
 * @return The duration, or a {@link ParseError} if the string is not a valid xsd:duration.
 */
export function parseDuration(durationStr: string): Partial<IDurationRepresentation> | ParseError {
  // https://www.w3.org/TR/xmlschema-2/#duration-lexical-repr
  const [ dayNotation, timeNotation ] = durationStr.split('T');

  // Handle date part
  const formattedDayDur = dayNotation.replaceAll(/^(-)?P(\d+Y)?(\d+M)?(\d+D)?$/gu, '$11S!$2!$3!$4');
  if (formattedDayDur === dayNotation) {
    return new ParseError(durationStr, 'duration');
  }

  const durationStrings = formattedDayDur.split('!');
  if (timeNotation !== undefined) {
    const formattedTimeDur = timeNotation.replaceAll(/^(\d+H)?(\d+M)?(\d+(\.\d+)?S)?$/gu, '$1!$2!$3');

    if (timeNotation === '' || timeNotation === formattedTimeDur) {
      return new ParseError(durationStr, 'duration');
    }
    durationStrings.push(...formattedTimeDur.split('!'));
  }
  const duration = durationStrings.map(str => str.slice(0, -1));
  if (!duration.slice(1).some(Boolean)) {
    return new ParseError(durationStr, 'duration');
  }

  const sign = <-1 | 1> Number(duration[0]);
  return simplifyDurationRepresentation({
    year: duration[1] ? sign * Number(duration[1]) : undefined,
    month: duration[2] ? sign * Number(duration[2]) : undefined,
    day: duration[3] ? sign * Number(duration[3]) : undefined,
    hours: duration[4] ? sign * Number(duration[4]) : undefined,
    minutes: duration[5] ? sign * Number(duration[5]) : undefined,
    seconds: duration[6] ? sign * Number(duration[6]) : undefined,
  });
}

/**
 * Parses an xsd:yearMonthDuration.
 * @param durationStr The string to parse.
 * @return The duration, or a {@link ParseError} if the string is not a valid xsd:yearMonthDuration.
 */
export function parseYearMonthDuration(durationStr: string): Partial<IYearMonthDurationRepresentation> | ParseError {
  const res = parseDuration(durationStr);
  if (isExpressionError(res) || [ res.day, res.hours, res.minutes, res.seconds ].some(Boolean)) {
    return new ParseError(durationStr, 'yearMonthDuration');
  }
  return res;
}

/**
 * Parses an xsd:dayTimeDuration.
 * @param durationStr The string to parse.
 * @return The duration, or a {@link ParseError} if the string is not a valid xsd:dayTimeDuration.
 */
export function parseDayTimeDuration(durationStr: string): Partial<IDayTimeDurationRepresentation> | ParseError {
  const res = parseDuration(durationStr);
  if (isExpressionError(res) || [ res.year, res.month ].some(Boolean)) {
    return new ParseError(durationStr, 'dayTimeDuration');
  }
  return res;
}
